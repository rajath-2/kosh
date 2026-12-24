// Pure parse/compute + persistence. No native imports (jest-importable).
import { Q, type Database } from '@nozbe/watermelondb';
import { database } from '@/db';
import type BillSplit from '@/db/models/BillSplit';
import type BillSplitItem from '@/db/models/BillSplitItem';
import type BillSplitParticipant from '@/db/models/BillSplitParticipant';
import type BillSplitItemAssignment from '@/db/models/BillSplitItemAssignment';
import type Receivable from '@/db/models/Receivable';
import type Transaction from '@/db/models/Transaction';
import { systemCategoryId } from '@/transfers/TransferService';
import { checkOverspend } from '@/budgets/OverspendNotifier';
import { cancelFallback } from '@/notifications/FallbackNotifier';
import { firstJsonObject } from '@/llm/prompt';
import { toPaise } from '@/format/currency';

// price is the LINE TOTAL in paise (amount printed on the receipt line); quantity is informational only.
export interface BillItem { name: string; price: number; quantity: number; }
export interface BillExtract { items: BillItem[]; tax: number; tip: number; total: number; }

const MAX_OCR = 3000; // chars; keeps prompt + 512 generated tokens inside n_ctx 2048
export const EXTRACT_MAX_TOKENS = 512;
// Receipts are rounded to the rupee; allow that much slack before warning.
const TOTAL_SLACK = 100;

// Asks for rupees (a 1B model is far more reliable with "450.50" than "45050"); parse converts to paise.
export function buildItemsPrompt(ocrText: string): string {
  return [
    'Extract line items from this receipt. Amounts are in rupees. price is the line total exactly as printed on the receipt (not per unit).',
    'Return JSON only: {"items": [{"name": "...", "price": 0.0, "quantity": 1}], "tax": 0.0, "tip": 0.0, "total": 0.0}',
    '',
    `Receipt: "${ocrText.slice(0, MAX_OCR)}"`,
  ].join('\n');
}

// Null for anything that isn't a usable bill. Invalid rows are dropped; none left -> null.
export function parseItemsResponse(raw: string): BillExtract | null {
  const obj = firstJsonObject(raw);
  if (!obj) return null;
  let j: any;
  try { j = JSON.parse(obj); } catch { return null; }
  if (!Array.isArray(j?.items)) return null;
  const items: BillItem[] = [];
  for (const i of j.items) {
    const name = typeof i?.name === 'string' ? i.name.trim() : '';
    const price = toPaise(i?.price);
    const q = i?.quantity === undefined ? 1 : Number(i.quantity);
    const quantity = Number.isInteger(q) && q >= 1 ? q : 1;
    if (!name || !Number.isSafeInteger(price) || price < 0) continue;
    items.push({ name, price, quantity });
  }
  if (items.length === 0) return null;
  const amt = (v: unknown) => { const p = v === undefined || v === null ? 0 : toPaise(v); return Number.isSafeInteger(p) && p >= 0 ? p : 0; };
  return { items, tax: amt(j.tax), tip: amt(j.tip), total: amt(j.total) };
}

// ---- OCR text -> rows -> items (no LLM) ----

type OcrLine = { text: string; frame?: { top: number; left: number; height: number } };
const mid = (l: OcrLine) => l.frame!.top + l.frame!.height / 2;

// ML Kit returns receipts column by column (all names, then all prices). Rebuild printed rows from line positions:
// lines whose vertical centres are within half a line height share a row, read left to right.
// shortcut: assumes the photo is roughly level; a strongly tilted receipt can still split rows, deskew if that shows up.
export function layoutRows(lines: OcrLine[]): string[] {
  if (lines.some(l => !l.frame)) return lines.map(l => l.text);
  const rows: OcrLine[][] = [];
  for (const l of [...lines].sort((a, b) => mid(a) - mid(b))) {
    const row = rows[rows.length - 1];
    if (row && Math.abs(mid(l) - mid(row[0]!)) <= Math.min(l.frame!.height, row[0]!.frame!.height) / 2) row.push(l);
    else rows.push([l]);
  }
  return rows.map(r => r.sort((a, b) => a.frame!.left - b.frame!.left).map(l => l.text).join('  '));
}

const NUM = /^\d[\d,.]*$/;
const CURRENCY = /\b(?:rs|inr)\b[.,]?|₹/gi; // "Rs." often OCRs as its own word, or as "Rs,"
const META = /\b(ph|phone|mob(ile)?|gstin|fssai|cin|sac|hsn|bill\s*no|inv(oice)?|table|date|time|token|kot|order|cover|pax|guest|cashier|waiter|steward|server|qty|items?\s*count|total\s*(qty|items?|quantity))\b/i;
const SKIP = /sub\s*-?\s*total|discount|round(ed)?\s*off|\bcash\b|change|balance|\bcard\b|\bupi\b|\bpaid\b|tender|sav(ed|ings)/i;
const FINAL = /grand\s*total|net\s*(amt|amount|anount|payable)|amount\s*(payable|due)|bill\s*amount|to\s*pay|rounded/i;
const TOTAL = /total/i;
const TAX = /\b(c|s|i|u)?[g8]st\b|\bvat\b|\btax|\bcess\b|service\s*charge/i; // 8ST: OCR of GST
const TIP = /\btip\b|gratuity/i;

// "1.917.17" is OCR for 1,917.17: every dot but the last is a thousands separator.
const money = (t: string) => toPaise(/^\d{1,3}(\.\d{3})+\.\d{1,2}$/.test(t) ? t.replace(/\.(?=.*\.)/g, ',') : t);
const qtyOf = (t: string | undefined) => (t && /^\d{1,2}(\.0+)?$/.test(t) ? parseInt(t, 10) : 0);

// Deterministic receipt parser. Rows are "label n n n": the last number is the line total, a small whole number two
// before it (or before a lone total) is the quantity. A tilted photo can push trailing numbers onto the next row, so a
// numbers-only row continues an item row that has fewer than three numbers. Items end at the first total/tax row;
// tax rows count until the final total (later GST-details tables repeat taxable amounts); total = largest total row.
export function parseReceiptText(text: string): BillExtract | null {
  const rows: { label: string; nums: string[] }[] = [];
  for (const line of text.split('\n')) {
    const tokens = line.replace(CURRENCY, ' ').replace(/\/-/g, '').trim().split(/\s+/).filter(Boolean);
    const nums: string[] = [];
    while (tokens.length && NUM.test(tokens[tokens.length - 1]!)) nums.unshift(tokens.pop()!);
    const label = tokens.join(' ').replace(/[:\-=@x*]+$/i, '').trim();
    const prev = rows[rows.length - 1];
    if (!label && nums.length && prev?.label && prev.nums.length > 0 && prev.nums.length < 3) { prev.nums.push(...nums); continue; }
    rows.push({ label, nums });
  }
  const items: BillItem[] = [];
  let tax = 0, tip = 0, total = 0, itemsDone = false, finalSeen = false;
  for (const row of rows) {
    // Columns are at most qty, rate, amount: earlier numbers are part of the name ("JOIE ALMOND MRP 60 2.00 57.14 114.28").
    const nums = row.nums.slice(-3);
    const label = [row.label, ...row.nums.slice(0, -3)].join(' ').trim();
    if (!nums.length || !/[a-z]{2,}/i.test(label) || META.test(label)) continue;
    const last = nums[nums.length - 1]!;
    const whole = last.split(/\.(?=\d{1,2}$)/)[0]!.replace(/\D/g, '');
    // Phone numbers, ids, HSN codes: over ₹9,99,999, or a 5+ digit number with no paise.
    if (whole.length > 6 || (whole.length >= 5 && !/\.\d{1,2}$/.test(last))) continue;
    const amount = money(last);
    if (!Number.isSafeInteger(amount) || amount <= 0) continue;
    if (SKIP.test(label)) { itemsDone = true; continue; }
    if (TAX.test(label)) { if (!finalSeen) tax += amount; itemsDone = true; continue; }
    if (TIP.test(label)) { tip += amount; continue; }
    if (FINAL.test(label) || TOTAL.test(label)) { total = Math.max(total, amount); finalSeen ||= FINAL.test(label); itemsDone = true; continue; }
    if (itemsDone) continue;
    // Quantity is a column before the amount, or leads the row ("2 Masala Dosa 160").
    const lead = /^(\d{1,2})\s+(?=[a-z])/i.exec(label);
    const q = qtyOf(nums.length >= 3 ? nums[nums.length - 3] : nums.length === 2 ? nums[0] : undefined) || (lead ? parseInt(lead[1]!, 10) : 1);
    items.push({ name: lead ? label.slice(lead[0].length) : label, price: amount, quantity: q >= 1 ? q : 1 });
  }
  if (items.length === 0) return null;
  return { items, tax, tip, total: total || items.reduce((s, i) => s + i.price, 0) + tax + tip };
}

export function checkTotals(e: BillExtract): { ok: boolean; expected: number } {
  const expected = e.items.reduce((s, i) => s + i.price, 0) + e.tax + e.tip;
  return { ok: Math.abs(expected - e.total) <= TOTAL_SLACK, expected };
}

// Returns the new bill (its id is what Task 25 routes on). Bill + items go in one batch so a failure leaves nothing behind.
export async function saveBill(e: BillExtract, imageRef: string | null, db: Database = database): Promise<BillSplit> {
  return db.write(async () => {
    const bill = db.get<BillSplit>('bill_splits').prepareCreate(b => {
      b.imageRef = imageRef; b.totalAmount = e.total; b.taxAmount = e.tax; b.tipAmount = e.tip; b.occurredAt = new Date();
    });
    await db.batch(bill, ...e.items.map(i => db.get<BillSplitItem>('bill_split_items').prepareCreate(r => {
      r.billSplitId = bill.id; r.itemName = i.name; r.price = i.price; r.quantity = i.quantity;
    })));
    return bill;
  });
}

// ---- Phase 2: participants, assignment, settlement ----

export const ME = 'me'; // participant key of the user
export interface SplitPerson { key: string; name: string; contactId: string | null; }
export interface PersonShare { key: string; itemSubtotal: number; taxTipShare: number; total: number; }

// Largest-remainder apportionment: integer parts sum EXACTLY to total; ties go to the earlier index.
export function apportion(total: number, weights: number[]): number[] {
  if (weights.length === 0) return [];
  const wsum = weights.reduce((a, b) => a + b, 0);
  const w = wsum > 0 ? weights : weights.map(() => 1);
  const sum = wsum > 0 ? wsum : weights.length;
  const out = w.map(x => Math.floor((total * x) / sum));
  const left = total - out.reduce((a, b) => a + b, 0);
  const order = w.map((x, i) => ({ i, r: (total * x) % sum })).sort((a, b) => b.r - a.r || a.i - b.i);
  for (let k = 0; k < left; k++) out[order[k]!.i]!++;
  return out;
}

// Items with no assignee are reported in `unassigned` (indices) and contribute nothing; callers must block on them.
export function computeSettlement(args: {
  items: { price: number; assignees: string[] }[]; total: number; participants: string[];
}): { shares: PersonShare[]; unassigned: number[]; total: number } {
  const idx = new Map(args.participants.map((k, i) => [k, i]));
  const sub = args.participants.map(() => 0);
  const unassigned: number[] = [];
  args.items.forEach((it, n) => {
    const who = [...new Set(it.assignees)].filter(a => idx.has(a));
    if (who.length === 0) { unassigned.push(n); return; }
    apportion(it.price, who.map(() => 1)).forEach((v, j) => { sub[idx.get(who[j]!)!]! += v; });
  });
  // `total` (the amount actually charged) is apportioned by item subtotal, so tax, tip, discounts and any OCR gap fold in
  // proportionally and shares always sum exactly to it. taxTipShare = total - itemSubtotal (negative for a discount).
  const tot = apportion(args.total, sub);
  const shares = args.participants.map((key, i) => ({ key, itemSubtotal: sub[i]!, taxTipShare: tot[i]! - sub[i]!, total: tot[i]! }));
  return { shares, unassigned, total: shares.reduce((a, s) => a + s.total, 0) };
}

export const BILL_MATCH_WINDOW_MS = 7 * 24 * 60 * 60 * 1000; // bills are often split days later; the user confirms the match
type DebitRow = { id: string; amount: number; direction: string; accountRef: string | null; billSplitId: string | null; occurredAt: Date };

// Possible original captures of the full bill, closest in time first. The USER picks one (never auto-reconciled).
export function findBillDebitCandidates(
  rows: DebitRow[], args: { billTotal: number; occurredAt: Date; paidByAccountId?: string; windowMs?: number },
): string[] {
  const dist = (t: DebitRow) => Math.abs(t.occurredAt.getTime() - args.occurredAt.getTime());
  return rows
    .filter(t => t.direction === 'debit' && t.amount === args.billTotal && (!args.paidByAccountId || t.accountRef === args.paidByAccountId)
      && !t.billSplitId && dist(t) <= (args.windowMs ?? BILL_MATCH_WINDOW_MS))
    .sort((a, b) => dist(a) - dist(b)).map(t => t.id);
}

export async function loadBillDebitCandidates(billId: string, db: Database = database): Promise<Transaction[]> {
  const bill = await db.get<BillSplit>('bill_splits').find(billId);
  const w = BILL_MATCH_WINDOW_MS, at = bill.occurredAt.getTime();
  const rows = await db.get<Transaction>('transactions').query(
    Q.where('direction', 'debit'), Q.where('amount', bill.totalAmount), Q.where('linked_transaction_id', null), Q.where('source_package', Q.notEq('bill_split')),
    Q.where('bill_split_id', null), Q.where('occurred_at', Q.between(at - w, at + w)),
  ).fetch();
  const order = findBillDebitCandidates(rows, { billTotal: bill.totalAmount, occurredAt: bill.occurredAt });
  return order.map(id => rows.find(r => r.id === id)!);
}

export const loadBillItems = (billId: string, db: Database = database) =>
  db.get<BillSplitItem>('bill_split_items').query(Q.where('bill_split_id', billId)).fetch();

export interface CreateSplitInput {
  billId: string;
  people: SplitPerson[];                       // must include ME
  assignments: Record<string, string[]>;       // itemId -> person keys
  paidBy: { type: 'me' } | { type: 'own_account'; accountId: string };
  categoryId: string;                          // category of the user's-share adjustment
  originalDebitId: string | null;              // user-picked captured debit to reconcile, if any
}

// Budget impact = the user's share only. ONE batch writes: bill payer, participants (+amount owed), assignments,
// the adjustment debit (user share, counts as spend), settlement credits (others' shares, linked to the adjustment)
// and bill_split_id on the picked original debit (drops it from every total). Synthetic rows carry no account_ref, so
// balances are untouched, and use account_ref_type null / status categorized, so pair matching and capture logic ignore them.
export async function createSplit(input: CreateSplitInput, db: Database = database): Promise<{ adjustmentId: string; shares: PersonShare[] }> {
  if (!input.people.some(p => p.key === ME)) throw new Error('participants must include me');
  if (new Set(input.people.map(p => p.key)).size !== input.people.length) throw new Error('duplicate participant keys');
  let adjustmentId = '';
  let shares: PersonShare[] = [];
  await db.write(async () => {
    const bill = await db.get<BillSplit>('bill_splits').find(input.billId);
    if (bill.paidByType) throw new Error('bill already split');
    const items = await loadBillItems(input.billId, db);
    const txns = db.get<Transaction>('transactions');
    const orig = input.originalDebitId ? await txns.find(input.originalDebitId) : null;
    const payer = input.paidBy.type === 'own_account' ? input.paidBy.accountId : null;
    if (orig && (orig.billSplitId || orig.direction !== 'debit' || (orig.accountRef ?? null) !== payer)) {
      throw new Error('original debit is not reconcilable');
    }
    // D = what was actually charged; shares sum exactly to it so the excluded original is fully replaced.
    const s = computeSettlement({
      items: items.map(i => ({ price: i.price, assignees: input.assignments[i.id] ?? [] })),
      total: orig ? orig.amount : bill.totalAmount, participants: input.people.map(p => p.key),
    });
    if (s.unassigned.length) throw new Error('unassigned items');
    shares = s.shares;
    const occurredAt = orig?.occurredAt ?? bill.occurredAt; // the day it was paid, not the day it was split
    const settlementCat = await systemCategoryId('settlement', db);
    const mk = (t: Transaction, over: Partial<Transaction>) => Object.assign(t, {
      rawCaptureText: splitText(bill.id), captureChannel: 'manual_entry', sourcePackage: 'bill_split', confidence: 1,
      status: 'categorized', accountRef: null, accountRefType: null, occurredAt, billSplitId: null,
    }, over);
    const mine = shares.find(x => x.key === ME)!;
    const adjustment = txns.prepareCreate(t => mk(t, {
      direction: 'debit', amount: mine.total, merchantRaw: 'Bill split (your share)', categoryId: input.categoryId,
    }));
    adjustmentId = adjustment.id;
    const prepared: any[] = [adjustment];
    for (const p of input.people) {
      const share = shares.find(x => x.key === p.key)!;
      const part = db.get<BillSplitParticipant>('bill_split_participants').prepareCreate(r => {
        r.billSplitId = bill.id; r.name = p.name; r.linkedContactId = p.contactId; r.amountOwed = share.total;
      });
      prepared.push(part);
      for (const it of items) {
        if (!(input.assignments[it.id] ?? []).includes(p.key)) continue;
        prepared.push(db.get<BillSplitItemAssignment>('bill_split_item_assignments').prepareCreate(r => { r.itemId = it.id; r.participantId = part.id; }));
      }
      if (p.key !== ME && share.total > 0) {
        // Owed-to-me tracker entry (no transaction effect); same batch so it can't diverge from the split.
        prepared.push(db.get<Receivable>('receivables').prepareCreate(r => {
          r.personName = p.name; r.contactId = p.contactId; r.amount = share.total; r.amountRepaid = 0;
          r.note = null; r.source = 'bill_split'; r.billSplitId = bill.id; r.settledAt = null;
        }));
        prepared.push(txns.prepareCreate(t => mk(t, {
          direction: 'credit', amount: share.total, merchantRaw: `Bill split (${p.name})`, categoryId: settlementCat,
          linkedTransactionId: adjustment.id, counterpartyContactId: p.contactId,
        })));
      }
    }
    prepared.push(bill.prepareUpdate(b => {
      b.paidByType = input.paidBy.type === 'me' ? 'me' : 'own_account';
      b.paidBy = payer;
      b.occurredAt = occurredAt;
    }));
    if (orig) {
      // Reconciled: it keeps its category but no longer needs review (it's excluded from totals via bill_split_id).
      prepared.push(orig.prepareUpdate(t => { t.billSplitId = bill.id; t.status = 'categorized'; }));
    }
    await db.batch(...prepared);
  });
  if (input.originalDebitId) {
    try { await cancelFallback(input.originalDebitId); } catch (e) { console.error('fallback cancel failed', e); }
  }
  if (shares.find(x => x.key === ME)!.total > 0) await checkOverspend(adjustmentId, db); // never throws; 0-share adjustment is only a link target
  return { adjustmentId, shares };
}

// Entries a split creates carry the bill's id in their text, so undoing it finds exactly those. Splits made before that
// are recognised by having the bill's own timestamp.
const LEGACY_TEXT = 'Bill split';
const splitText = (billId: string) => `${LEGACY_TEXT} ${billId}`;
const madeBy = (bill: BillSplit) => (t: Transaction) => t.rawCaptureText === splitText(bill.id)
  || (t.rawCaptureText === LEGACY_TEXT && t.occurredAt.getTime() === bill.occurredAt.getTime());

/** The split this transaction belongs to: the payment it replaced or one of the entries it created. */
export async function splitOf(txn: Transaction, db: Database = database): Promise<BillSplit | null> {
  const bills = await db.get<BillSplit>('bill_splits').query().fetch();
  return bills.find(b => (txn.sourcePackage === 'bill_split' ? madeBy(b)(txn) : b.id === txn.billSplitId)) ?? null;
}

/**
 * Removes a bill and everything its split created (your share, settlements, what people owe). The original payment counts in
 * full again, and money already matched as a repayment for it goes back to Money Received.
 */
export async function undoSplit(billId: string, db: Database = database): Promise<void> {
  const receivedId = await systemCategoryId('money_received', db);
  const uncategorizedId = await systemCategoryId('uncategorized', db);
  await db.write(async () => {
    const txns = db.get<Transaction>('transactions');
    const bill = await db.get<BillSplit>('bill_splits').find(billId);
    const of = (table: string) => db.get(table).query(Q.where('bill_split_id', billId)).fetch();
    const [items, people, owed, originals, synthetic, repaid] = await Promise.all([
      of('bill_split_items'), of('bill_split_participants'), of('receivables'),
      txns.query(Q.where('bill_split_id', billId)).fetch(), txns.query(Q.where('source_package', 'bill_split')).fetch(),
      txns.query(Q.where('repayment', Q.notEq(null))).fetch(),
    ]);
    const shares = await db.get('bill_split_item_assignments').query(Q.where('item_id', Q.oneOf(items.map(i => i.id)))).fetch();
    const gone = new Set(owed.map(r => r.id));
    const others = await db.get<Receivable>('receivables').query().fetch();
    const freed = repaid.filter(t => t.repayment && (JSON.parse(t.repayment) as { id: string }[]).some(p => gone.has(p.id)));
    // One repayment can cover this bill and another entry; the other entry is owed again too.
    const back = new Map<string, number>();
    for (const t of freed) for (const p of JSON.parse(t.repayment!) as { id: string; amount: number }[]) if (!gone.has(p.id)) back.set(p.id, (back.get(p.id) ?? 0) + p.amount);
    await db.batch(
      ...originals.map(t => t.prepareUpdate(x => { x.billSplitId = null; if (x.categoryId === uncategorizedId) x.status = 'needs_review'; })),
      ...freed.map(t => t.prepareUpdate(x => { x.categoryId = receivedId; x.repayment = ''; })),
      ...others.filter(r => back.has(r.id)).map(r => r.prepareUpdate(x => { x.amountRepaid = Math.max(0, x.amountRepaid - back.get(r.id)!); x.settledAt = null; })),
      ...[...items, ...people, ...shares, ...owed, ...synthetic.filter(madeBy(bill)), bill].map(r => r.prepareDestroyPermanently()),
    );
  });
}

/** Done must stay blocked while the debit-candidate query is in flight, or the original debit is never reconciled (double count). */
export function summaryNeedsPick(a: { loading: boolean; candidateCount: number; originalId: string | null; noneChosen: boolean }): boolean {
  return a.loading || (a.candidateCount > 0 && !a.originalId && !a.noneChosen);
}
