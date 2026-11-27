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

// Rupees (number or text like "1,250.50", "₹450", "Rs. 45") -> integer paise; NaN if unusable.
export function toPaise(v: unknown): number {
  const n = typeof v === 'string' ? parseFloat(v.replace(/,|₹|rs\.?|inr|\s/gi, '')) : v;
  return typeof n === 'number' && Number.isFinite(n) ? Math.round(n * 100) : NaN;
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

export const BILL_MATCH_WINDOW_MS = 24 * 60 * 60 * 1000;
type DebitRow = { id: string; amount: number; direction: string; accountRef: string | null; billSplitId: string | null; occurredAt: Date };

// Possible original captures of the full bill, closest in time first. The USER picks one (never auto-reconciled).
export function findBillDebitCandidates(
  rows: DebitRow[], args: { billTotal: number; occurredAt: Date; paidByAccountId: string; windowMs?: number },
): string[] {
  const dist = (t: DebitRow) => Math.abs(t.occurredAt.getTime() - args.occurredAt.getTime());
  return rows
    .filter(t => t.direction === 'debit' && t.amount === args.billTotal && t.accountRef === args.paidByAccountId
      && !t.billSplitId && dist(t) <= (args.windowMs ?? BILL_MATCH_WINDOW_MS))
    .sort((a, b) => dist(a) - dist(b)).map(t => t.id);
}

export async function loadBillDebitCandidates(billId: string, accountId: string, db: Database = database): Promise<Transaction[]> {
  const bill = await db.get<BillSplit>('bill_splits').find(billId);
  const w = BILL_MATCH_WINDOW_MS, at = bill.occurredAt.getTime();
  const rows = await db.get<Transaction>('transactions').query(
    Q.where('direction', 'debit'), Q.where('amount', bill.totalAmount), Q.where('account_ref', accountId),
    Q.where('bill_split_id', null), Q.where('occurred_at', Q.between(at - w, at + w)),
  ).fetch();
  const order = findBillDebitCandidates(rows, { billTotal: bill.totalAmount, occurredAt: bill.occurredAt, paidByAccountId: accountId });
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
    if (orig && (orig.billSplitId || orig.direction !== 'debit' || input.paidBy.type !== 'own_account' || orig.accountRef !== input.paidBy.accountId)) {
      throw new Error('original debit is not reconcilable');
    }
    // D = what was actually charged; shares sum exactly to it so the excluded original is fully replaced.
    const s = computeSettlement({
      items: items.map(i => ({ price: i.price, assignees: input.assignments[i.id] ?? [] })),
      total: orig ? orig.amount : bill.totalAmount, participants: input.people.map(p => p.key),
    });
    if (s.unassigned.length) throw new Error('unassigned items');
    shares = s.shares;
    const settlementCat = await systemCategoryId('settlement', db);
    const mk = (t: Transaction, over: Partial<Transaction>) => Object.assign(t, {
      rawCaptureText: 'Bill split', captureChannel: 'manual_entry', sourcePackage: 'bill_split', confidence: 1,
      status: 'categorized', accountRef: null, accountRefType: null, occurredAt: bill.occurredAt, billSplitId: null,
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
      b.paidBy = input.paidBy.type === 'me' ? null : input.paidBy.accountId;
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

/** Done must stay blocked while the debit-candidate query is in flight, or the original debit is never reconciled (double count). */
export function summaryNeedsPick(a: { loading: boolean; candidateCount: number; originalId: string | null; noneChosen: boolean }): boolean {
  return a.loading || (a.candidateCount > 0 && !a.originalId && !a.noneChosen);
}
