import { Q, Database } from '@nozbe/watermelondb';
import { database as defaultDatabase } from '@/db';
import Transaction from '@/db/models/Transaction';
import CategoryMerchantMap from '@/db/models/CategoryMerchantMap';
import { parseForSource } from './parsers';
import { isDuplicate, merchantSimilarity, namesConflict, namesIncomparable, type MergedGuess } from './dedup';
import { reconcileImports } from './reconcile';
import { SPLIT, captureEntry, entriesOf, srcId } from './captureEntry';
import { normalizeMerchantKey } from './merchantKey';
import { attributeIngestedTransaction, attributeSource, accountForSource, linkedSmsSenders } from '@/accounts/OwnAccountService';
import { applyDirectMatch, runPairMatching, systemCategoryId } from '@/transfers/TransferService';
import { recomputeAll, recomputeForAccounts } from '@/accounts/BalanceService';
import { refundablePayments } from '@/transactions/TransactionService';
import { tryDirectMatch } from '@/transfers/directMatch';
import { applyContactMatch, buildLabelUpdate, findContactMatch } from '@/contacts/ContactService';
import type Contact from '@/db/models/Contact';
import type OwnAccount from '@/db/models/OwnAccount';
import { checkOverspend } from '@/budgets/OverspendNotifier';
import { maybeShowFallback, cancelFallback } from '@/notifications/FallbackNotifier';
import { ParsedCapture, CaptureChannel } from './types';
import { parseLearned, learnTemplate, sourceKey } from './learnedTemplates';
import type Category from '@/db/models/Category';
import { redact } from './redact';
import { directionFromText } from './direction';
import { isAllowedSmsSender } from './allowlists';
import { scheduleBillReminders } from '@/reminders/billReminders';

const stillOpen = (t: Transaction) => t.status === 'needs_review' && !t.linkedTransactionId;
const DEDUP_WINDOW_MS = 5 * 60 * 1000;

const DOUBTFUL_WINDOW_MS = 60 * 1000; // names that point to different payees: only alerts that came together are one payment
const REF_WINDOW_MS = 3 * 24 * 60 * 60 * 1000; // a bank can send the second SMS of a payment hours later
const REFUND = /\b(refund\w*|revers(al|ed))\b/i;
const isRefundText = (t: Transaction) => REFUND.test(`${t.rawCaptureText} ${t.secondaryCaptureText ?? ''}`);

const addEntries = (t: Transaction, more: string[]) => [...new Set([...entriesOf(t), ...more])].join('\n');
/** A row takes one capture per source: a second one from the same app/sender is a different payment (unless same UPI ref). */
function heardFrom(t: Transaction, key: string): boolean {
  if (t.captureSources == null && t.secondaryCaptureText != null) return true; // pre-v4 row already holds its one extra copy
  return entriesOf(t).some(e => e.startsWith(key + '|'));
}

/** An SMS from the inbox that Kosh could read. */
export type ReadSms = { sender: string; body: string; date: number; parsed: ParsedCapture };

export class CaptureService {
  // Optional db so tests can inject a LokiJS database (see src/test/db.ts).
  // Default resolved lazily so importing the module-level singleton never touches `@/db`.
  constructor(private injectedDb?: Database) {}
  private get database(): Database { return this.injectedDb ?? defaultDatabase; }

  /**
   * Converge point for BOTH capture channels (notification + sms).
   * Returns the new row, or null when merged into an existing duplicate.
   * `quiet` (reading old SMS from the inbox): no prompts or alerts, and the caller runs finishQuiet once at the end.
   */
  async ingest(channel: CaptureChannel, source: string, original: string, timestamp: number, quiet = false): Promise<Transaction | null> {
    // Only the redacted text is ever stored or compared; learned templates were derived from redacted text too.
    const text = redact(original);
    const parsed = parseForSource(source, original, timestamp) ?? await parseLearned(this.database, channel, source, text, timestamp);
    const entry = captureEntry(channel, source, text);
    // Never '' — backups FK-check category_id; needs_review (status) is what marks the row for review.
    const uncategorizedId = await systemCategoryId('uncategorized', this.database);
    const occurredAt = parsed?.timestamp ?? timestamp;
    const account = await accountForSource(channel, source, this.database, original); // original: the stored text has no account digits
    let mergedInto: Transaction | null = null;
    let gainedName = false;
    const created = await this.database.write(async () => {
      const txns = this.database.collections.get<Transaction>('transactions');
      // 0. Android re-posts/updates notifications: an identical capture from the same source is not a new payment (placeholders too).
      const reposts = await txns.query(
        Q.where('source_package', source), Q.where('capture_channel', channel), Q.where('raw_capture_text', text),
        Q.where('occurred_at', Q.between(occurredAt - DEDUP_WINDOW_MS, occurredAt + DEDUP_WINDOW_MS)),
      ).fetchCount();
      // A notification already merged into an SMS row lives in secondary_capture_*: its re-post is not a new payment either.
      const secondaryReposts = await txns.query(
        Q.where('secondary_capture_channel', channel), Q.where('secondary_capture_text', text),
        Q.where('occurred_at', Q.between(occurredAt - DEDUP_WINDOW_MS, occurredAt + DEDUP_WINDOW_MS)),
      ).fetchCount();
      // Copies beyond the second keep only their hash.
      const hashedReposts = await txns.query(
        Q.where('capture_sources', Q.like(`%${Q.sanitizeLikeString(entry)}%`)),
        Q.where('occurred_at', Q.between(occurredAt - DEDUP_WINDOW_MS, occurredAt + DEDUP_WINDOW_MS)),
      ).fetchCount();
      if (reposts > 0 || secondaryReposts > 0 || hashedReposts > 0) return null;
      // 1. Dedup against existing rows
      const found = await this.findDuplicate(parsed, timestamp, srcId(channel, source), account);
      const existing = found?.row;
      if (existing) {
        // The incoming capture is discarded: keep what only it knew (account, UPI ref, payee), never overwriting the survivor's.
        const incomingAccount = existing.accountRef ? null : account;
        gainedName = !existing.merchantRaw.trim() && !!parsed!.merchantRaw.trim();
        const guess: MergedGuess = {
          channel, source, text, entries: [entry], amount: parsed!.amount, direction: parsed!.direction, merchantRaw: parsed!.merchantRaw,
          upiRefNo: parsed!.upiRefNo ?? null, occurredAt, account, names: [existing.merchantRaw, parsed!.merchantRaw],
          took: { ref: !existing.upiRefNo && !!parsed!.upiRefNo, name: gainedName, account: !!incomingAccount },
        };
        await existing.update(t => {
          if (found.guess) t.mergedGuess = JSON.stringify(guess);
          if (t.secondaryCaptureText == null) { t.secondaryCaptureText = text; t.secondaryCaptureChannel = channel; }
          t.captureSources = addEntries(t, [entry]);
          if (incomingAccount) { t.accountRef = incomingAccount; t.accountRefType = 'own_account'; }
          t.upiRefNo = t.upiRefNo ?? parsed!.upiRefNo ?? null;
          if (gainedName) t.merchantRaw = parsed!.merchantRaw;
        });
        if (incomingAccount || gainedName) mergedInto = existing;
        return null;
      }
      // 2. Create row (parser-null = placeholder)
      return txns.create(t => {
        t.rawCaptureText = text;
        t.captureChannel = channel;
        t.sourcePackage = source;
        t.amount = parsed?.amount ?? 0;
        t.direction = parsed?.direction ?? 'debit';
        t.merchantRaw = parsed?.merchantRaw ?? '[unparsed]';
        t.upiRefNo = parsed?.upiRefNo ?? null;
        t.categoryId = uncategorizedId;
        t.status = 'needs_review';
        t.occurredAt = new Date(occurredAt);
        t.captureSources = entry;
      });
    });
    const adopted = mergedInto as Transaction | null;
    if (adopted) {
      try { await recomputeForAccounts([adopted.accountRef], this.database); }
      catch (e) { console.error('balance recompute failed', e); }
      // The row only now has an account (it came from an unlinked notification), so it can pair with the other leg.
      try { await runPairMatching(this.database); } catch (e) { console.error('transfer detection failed', e); }
      if (gainedName) {
        try {
          await this.fileRow(adopted.id, quiet);
          if (!quiet) await maybeShowFallback(adopted, this.database); // a nameless row never prompted
        } catch (e) { console.error('filing merged row failed', e); }
      }
    }
    // 3. Source attribution — outside the write block (it opens its own)
    if (created) {
      // Never reject ingest after the row exists.
      try { await attributeIngestedTransaction(created.id, account, this.database); }
      catch (e) { console.error('source attribution failed', e); }
      if (!quiet) {
        try { await recomputeForAccounts([account], this.database); }
        catch (e) { console.error('balance recompute failed', e); }
      }
    }
    // Transfer detection: direct match needs the ParsedCapture; pair matching reads DB rows. Never rejects ingest.
    if (created) {
      try {
        if (parsed) await applyDirectMatch(created.id, parsed, this.database);
        if (quiet) return created;
        await runPairMatching(this.database);
        await this.fileRow(created.id);
      } catch (e) { console.error('transfer detection failed', e); }
      // Still needs review after all matching: ask the user. Never rejects ingest.
      try {
        const fresh = await this.database.collections.get<Transaction>('transactions').find(created.id);
        await maybeShowFallback(fresh, this.database);
        if (fresh.direction === 'debit') await scheduleBillReminders(this.database); // paying a bill moves its reminder to next month
      } catch (e) { console.error('fallback notification failed', e); }
    }
    return created;
  }

  /**
   * Quiet ingest of many old SMS, oldest first; returns how many rows were added. Every save redraws all open screens
   * (about a second on a full phone), so rows are saved together. Copies with the same UPI ref are merged on the way;
   * a message that may be a copy of something without a matching ref goes through ingest, which knows how to tell.
   */
  async ingestMany(messages: ReadSms[]): Promise<number> {
    const [uncategorizedId, internalId] = [await systemCategoryId('uncategorized', this.database), await systemCategoryId('internal_transfer', this.database)];
    const own = await this.database.collections.get<OwnAccount>('own_accounts').query().fetch();
    const txns = this.database.collections.get<Transaction>('transactions');
    const rows = await txns.query().fetch();
    const taken = new Set(rows.flatMap(entriesOf));
    type Seen = { ref: string | null; times: number[]; row: boolean };
    const byAmount = new Map<string, Seen[]>();
    const see = (amount: number, direction: string, s: Seen) => { const k = `${amount}|${direction}`; byAmount.set(k, [...(byAmount.get(k) ?? []), s]); return s; };
    for (const t of rows) see(t.amount, t.direction, { ref: t.upiRefNo, times: [t.occurredAt.getTime()], row: true });
    const items = messages.map(m => {
      const text = redact(m.body);
      return { m, text, entry: captureEntry('sms', m.sender, text), seen: see(m.parsed.amount, m.parsed.direction, { ref: m.parsed.upiRefNo || null, times: [m.parsed.timestamp, m.date], row: false }) };
    });
    const near = (a: Seen, b: Seen) => a.times.some(x => b.times.some(y => Math.abs(x - y) <= DEDUP_WINDOW_MS));
    const refKey = (p: ParsedCapture) => `${p.amount}|${p.direction}|${p.upiRefNo}`;
    const unsure = new Set(items.filter(({ m, entry, seen }) => taken.has(entry)
      || byAmount.get(`${m.parsed.amount}|${m.parsed.direction}`)!.some(o => o !== seen && (o.ref && seen.ref ? o.row && o.ref === seen.ref : near(o, seen)))));
    const unsureRefs = new Set([...unsure].filter(i => i.seen.ref).map(i => refKey(i.m.parsed)));

    type Draft = { m: ReadSms; text: string; entries: string[]; second: string | null; account: string | null; merchantRaw: string; internal: boolean };
    const drafts: Draft[] = [], byRef = new Map<string, Draft>(), oneByOne: ReadSms[] = [];
    for (const item of items) {
      const { m, text, entry, seen } = item, key = seen.ref && refKey(m.parsed);
      if (unsure.has(item) || (key && unsureRefs.has(key))) { oneByOne.push(m); continue; }
      const account = attributeSource(own.map(a => ({ id: a.id, accountTail: a.accountTail, linkedSourceSmsSender: a.linkedSourceSmsSender ?? null, linkedSourceNotificationPackage: null })), { channel: 'sms', source: m.sender, text: m.body });
      const first = key ? byRef.get(key) : undefined;
      if (first && Math.abs(first.m.parsed.timestamp - m.parsed.timestamp) <= REF_WINDOW_MS) {
        if (first.entries.includes(entry)) continue;
        first.entries.push(entry);
        first.second ??= text;
        first.account ??= account;
        if (!first.merchantRaw.trim()) first.merchantRaw = m.parsed.merchantRaw;
        continue;
      }
      const draft = { m, text, entries: [entry], second: null, account, merchantRaw: m.parsed.merchantRaw, internal: !!tryDirectMatch(m.parsed, own, account) };
      drafts.push(draft);
      if (key) byRef.set(key, draft);
    }
    if (drafts.length) await this.database.write(() => this.database.batch(...drafts.map(d => txns.prepareCreate(t => {
      t.rawCaptureText = d.text; t.captureChannel = 'sms'; t.sourcePackage = d.m.sender; t.captureSources = d.entries.join('\n');
      if (d.second != null) { t.secondaryCaptureText = d.second; t.secondaryCaptureChannel = 'sms'; }
      t.amount = d.m.parsed.amount; t.direction = d.m.parsed.direction; t.merchantRaw = d.merchantRaw; t.upiRefNo = d.m.parsed.upiRefNo ?? null;
      t.occurredAt = new Date(d.m.parsed.timestamp);
      if (d.account) { t.accountRef = d.account; t.accountRefType = 'own_account'; }
      t.categoryId = d.internal ? internalId : uncategorizedId; t.status = d.internal ? 'categorized' : 'needs_review';
    }))));
    let added = drafts.length;
    for (const m of oneByOne) if (await this.ingest('sms', m.sender, m.body, m.date, true)) added++;
    return added;
  }

  /**
   * Ends a run of quiet ingests: transfers are paired first, as in a live capture, then every open SMS row is filed by
   * fileRow's rules in one save. That includes rows left open by an import that was cut off.
   */
  async finishQuiet(): Promise<void> {
    await runPairMatching(this.database);
    const [receivedId, moneySentId] = [await systemCategoryId('money_received', this.database), await systemCategoryId('money_sent', this.database)];
    const contacts = await this.database.collections.get<Contact>('contacts').query(Q.where('used_for_money_sent', true)).fetch();
    const learned = new Map((await this.database.collections.get<CategoryMerchantMap>('category_merchant_map').query().fetch()).map(m => [m.merchantKey, m.categoryId]));
    const refunds: string[] = [], filed: string[] = [];
    await this.database.write(async () => {
      const open = await this.database.collections.get<Transaction>('transactions').query(Q.where('status', 'needs_review'), Q.where('capture_channel', 'sms'), Q.where('linked_transaction_id', null)).fetch();
      const updates = open.flatMap(t => {
        if (t.isUnparsed || t.amount <= 0) return [];
        let set: Partial<Pick<Transaction, 'categoryId' | 'status' | 'confidence' | 'counterpartyContactId'>>;
        if (t.direction === 'credit') {
          if (isRefundText(t)) { refunds.push(t.id); return []; }
          set = { categoryId: receivedId, status: 'categorized' };
        } else {
          const contact = findContactMatch(t.merchantRaw, contacts), known = learned.get(normalizeMerchantKey(t.merchantRaw) || '-');
          if (contact) set = buildLabelUpdate(contact, contacts.find(c => c.id === contact)!.defaultCategoryId ?? moneySentId);
          else if (known && known !== receivedId) set = { categoryId: known, status: 'categorized', confidence: 1.0 };
          else return [];
        }
        filed.push(t.id);
        return [t.prepareUpdate(x => { Object.assign(x, set); })];
      });
      if (updates.length) await this.database.batch(...updates);
    });
    for (const id of refunds) { // after the purchases they undo
      try { await this.fileRow(id, true); } catch (e) { console.error('filing imported row failed', e); }
    }
    for (const id of filed) cancelFallback(id).catch(e => console.error('fallback cancel failed', e));
    await recomputeAll(this.database);
  }

  /** Files a still-open row without asking: known contact, refund, received money, then a merchant categorized before. */
  private async fileRow(id: string, quiet = false): Promise<void> {
    const txn = await this.database.collections.get<Transaction>('transactions').find(id);
    if (!stillOpen(txn) || txn.isUnparsed) return;
    await applyContactMatch(id, this.database);
    await this.fileRefund(txn);
    await this.fileReceived(id);
    if (!stillOpen(txn)) { if (!quiet) await checkOverspend(id, this.database); return; }
    const key = normalizeMerchantKey(txn.merchantRaw);
    if (key === '') return;
    const known = await this.database.collections.get<CategoryMerchantMap>('category_merchant_map').query(Q.where('merchant_key', key)).fetch();
    if (known[0] && known[0].categoryId !== await systemCategoryId('money_received', this.database)) await this.applyLearnedCategory(id, known[0].categoryId, quiet);
  }

  /**
   * A credit that says "refund"/"reversed" goes back to the category of the purchase it undoes: the latest one from that
   * payee, or, when the message names nobody, the only recent payment of exactly that amount. Otherwise it stays Money Received.
   */
  private async fileRefund(txn: Transaction): Promise<void> {
    if (txn.direction !== 'credit' || !stillOpen(txn) || !isRefundText(txn)) return;
    const paid = await refundablePayments(txn, this.database);
    const sameAmount = paid.filter(p => p.amount === txn.amount);
    const original = paid.find(p => merchantSimilarity(p.merchantRaw, txn.merchantRaw) >= 0.5) ?? (sameAmount.length === 1 ? sameAmount[0] : null);
    if (!original) return;
    await this.database.write(() => txn.update(t => { t.categoryId = original.categoryId; t.status = 'categorized'; t.isRefund = true; t.refundFor = original.occurredAt; }));
  }

  /** Received money that isn't a transfer is Money Received, like Money Sent for debits; it never needs review. */
  private async fileReceived(transactionId: string): Promise<void> {
    const receivedId = await systemCategoryId('money_received', this.database);
    await this.database.write(async () => {
      const txn = await this.database.collections.get<Transaction>('transactions').find(transactionId);
      if (txn.direction !== 'credit' || txn.status !== 'needs_review' || txn.amount <= 0) return false;
      await txn.update(t => { t.categoryId = receivedId; t.status = 'categorized'; });
      return true;
    }).then(filed => (filed ? cancelFallback(transactionId).catch(e => console.error('fallback cancel failed', e)) : undefined));
  }

  private async findDuplicate(parsed: ParsedCapture | null, timestamp: number, incomingKey: string, account: string | null, excludeId?: string): Promise<{ row: Transaction; guess: boolean } | null> {
    if (!parsed) return null; // unparsed placeholder rows never dedup
    const txns = this.database.collections.get<Transaction>('transactions');
    if (parsed.upiRefNo) {
      const sameRef = await txns.query(
        Q.where('upi_ref_no', parsed.upiRefNo), Q.where('amount', parsed.amount), Q.where('direction', parsed.direction),
        Q.where('occurred_at', Q.between(parsed.timestamp - REF_WINDOW_MS, parsed.timestamp + REF_WINDOW_MS)),
      ).fetch();
      const hit = sameRef.find(t => t.id !== excludeId);
      if (hit) return { row: hit, guess: false };
    }
    const candidates = await txns.query(
      Q.where('amount', parsed.amount),
      Q.where('direction', parsed.direction),
      Q.where('occurred_at', Q.between(timestamp - DEDUP_WINDOW_MS, timestamp + DEDUP_WINDOW_MS)),
    ).fetch();
    const copies = (t: Transaction) => entriesOf(t).length + (t.captureSources == null && t.secondaryCaptureText != null ? 1 : 0);
    // Same-looking payments in one window: the row with the fewest copies is the one still waiting for this one.
    const similar = candidates.filter(existing => existing.id !== excludeId
      && !heardFrom(existing, incomingKey)
      && isDuplicate(
      { amount: existing.amount, direction: existing.direction, merchant_raw: existing.merchantRaw, upi_ref_no: existing.upiRefNo, occurred_at: existing.occurredAt.getTime() },
      parsed,
    )).sort((x, y) => copies(x) - copies(y))[0];
    if (similar) return { row: similar, guess: false };
    // An app notification and a bank SMS often name the payee differently, and only one has a ref. Every channel reports
    // each payment, so a row this channel hasn't reported yet is waiting for this copy; a second payment still gets its own row.
    const channel = incomingKey.slice(0, incomingKey.indexOf(':') + 1);
    const gap = (t: Transaction) => Math.abs(t.occurredAt.getTime() - parsed.timestamp);
    const waiting = candidates.filter(t => t.id !== excludeId && (t.captureChannel === 'sms' || t.captureChannel === 'notification')
      && !entriesOf(t).some(e => e.startsWith(channel)) && t.secondaryCaptureChannel !== channel.slice(0, -1)
      && !(t.upiRefNo && parsed.upiRefNo) && !(t.accountRef && account && t.accountRef !== account)
      && gap(t) <= DEDUP_WINDOW_MS && namesIncomparable(t.merchantRaw, parsed.merchantRaw),
    ).sort((x, y) => gap(x) - gap(y));
    for (const t of waiting) {
      if (gap(t) <= DOUBTFUL_WINDOW_MS || !(await this.differentPayees(t.merchantRaw, parsed.merchantRaw))) return { row: t, guess: true };
    }
    return null;
  }

  /** What earlier merges showed about this UPI ID decides; without any, the names themselves do. */
  private async differentPayees(a: string, b: string): Promise<boolean> {
    if (!a.trim() || !b.trim()) return false;
    const [vpa, name] = a.includes('@') ? [a, b] : [b, a];
    const past = await this.database.collections.get<Transaction>('transactions').query(
      Q.where('merged_guess', Q.like(`%${Q.sanitizeLikeString(vpa)}%`)), Q.where('capture_channel', Q.notEq('manual_entry')), // "lunch" isn't the payee's name
    ).fetch();
    const seen = past.flatMap(t => {
      const { names } = JSON.parse(t.mergedGuess!) as MergedGuess;
      return names.includes(vpa) ? names.filter(n => n && n !== vpa) : [];
    });
    return seen.length ? !seen.some(n => merchantSimilarity(n, name) >= 0.5) : namesConflict(a, b);
  }

  /**
   * "These were two payments": takes the copy that was merged without proof back out into its own row.
   * False when there is none, or the row is tied to a transfer, bill split or repayment.
   */
  async splitMerged(id: string): Promise<boolean> {
    const txns = this.database.collections.get<Transaction>('transactions');
    const row = await txns.find(id);
    const uncategorizedId = await systemCategoryId('uncategorized', this.database);
    const accounts = new Set((await this.database.collections.get('own_accounts').query().fetch()).map(a => a.id));
    const created = await this.database.write(async () => {
      if (!row.mergedGuess || row.linkedTransactionId || row.billSplitId || row.repayment) return null;
      const g = JSON.parse(row.mergedGuess) as MergedGuess;
      await row.update(t => {
        t.mergedGuess = null;
        t.captureSources = entriesOf(t).filter(e => !g.entries.includes(e)).join('\n');
        if (t.secondaryCaptureText === g.text) { t.secondaryCaptureText = null; t.secondaryCaptureChannel = null; }
        if (g.took.ref && t.upiRefNo === g.upiRefNo) t.upiRefNo = null;
        if (g.took.name && t.merchantRaw === g.merchantRaw) t.merchantRaw = '';
        if (g.took.account && t.accountRef === g.account) { t.accountRef = null; t.accountRefType = null; }
      });
      const account = g.account && accounts.has(g.account) ? g.account : null;
      return txns.create(t => {
        t.rawCaptureText = g.text; t.captureChannel = g.channel as Transaction['captureChannel']; t.sourcePackage = g.source; t.captureSources = [...g.entries, SPLIT].join('\n');
        t.amount = g.amount; t.direction = g.direction; t.merchantRaw = g.merchantRaw; t.upiRefNo = g.upiRefNo; t.occurredAt = new Date(g.occurredAt);
        t.categoryId = uncategorizedId; t.status = 'needs_review'; t.accountRef = account; t.accountRefType = account ? 'own_account' : null;
      });
    });
    if (!created) return false;
    try { await this.fileRow(created.id); await reconcileImports(this.database); await recomputeAll(this.database); }
    catch (e) { console.error('filing split-off row failed', e); }
    return true;
  }

  async isLinkedSender(sender: string): Promise<boolean> {
    return isAllowedSmsSender(sender, await linkedSmsSenders(this.database));
  }

  /** Returns false (no-op) for linked or bill-split rows: recategorizing them would break the transfer/split. */
  async applyCategory(transactionId: string, categoryId: string, source: 'notification' | 'app'): Promise<boolean> {
    const txns = this.database.collections.get<Transaction>('transactions');
    const txn = await txns.find(transactionId);
    const category = await this.database.collections.get<Category>('categories').find(categoryId);
    let alike: Transaction[] = [];
    const applied = await this.database.write(async () => {
      if (txn.linkedTransactionId || txn.billSplitId || txn.repayment) return false;
      await txn.update(t => {
        if (category.systemKey) t.isRefund = null;
        t.categoryId = categoryId;
        t.status = 'categorized';
        t.confidence = 1.0;  // human confirmed — always 1.0
      });
      // Learning loop: both entry points are HUMAN confirmations.
      // Never learn from rows with no merchant identity (BOB credits carry '' by design,
      // placeholders carry '[unparsed]') — a '' or 'unparsed' merchant_key would poison
      // learnedLookup for every later capture.
      const map = this.database.collections.get<CategoryMerchantMap>('category_merchant_map');
      const key = normalizeMerchantKey(txn.merchantRaw);
      // Money coming in says nothing about where paying that merchant belongs.
      if (key === '' || txn.isUnparsed || txn.direction === 'credit' || category.systemKey === 'money_received') return true;
      const existing = await map.query(Q.where('merchant_key', key)).fetch();
      if (existing.length > 0) {
        await existing[0].update(m => { m.categoryId = categoryId; m.source = 'user_correction'; });
      } else {
        await map.create(m => { m.merchantKey = key; m.categoryId = categoryId; m.source = 'user_correction'; });
      }
      // The same choice answers every other payment to this merchant that is still waiting for review.
      alike = (await txns.query(Q.where('status', 'needs_review'), Q.where('direction', 'debit')).fetch())
        .filter(t => t.id !== txn.id && !t.isUnparsed && normalizeMerchantKey(t.merchantRaw) === key);
      return true;
    });
    for (const t of alike) await this.applyLearnedCategory(t.id, categoryId, true);
    if (applied) await checkOverspend(transactionId, this.database);
    return applied;
  }

  /**
   * Manual/LLM fill for placeholder rows; re-runs pair matching since amount/direction may now match.
   * If the filled row duplicates another capture of the same payment (SMS + notification), it is merged into that row
   * and destroyed. Returns the id of the surviving row — callers must act on that id.
   */
  async updateUnparsed(transactionId: string, fields: { amount: number; merchantRaw: string; direction: 'debit' | 'credit' }, onlyIfStillUnparsed = false, learn = true): Promise<string> {
    const txn = await this.database.collections.get<Transaction>('transactions').find(transactionId);
    // The model can take "debited ... and credited to SHOP" for money in; what a person typed stands.
    if (onlyIfStillUnparsed) fields = { ...fields, direction: directionFromText(txn.rawCaptureText) ?? fields.direction };
    let skipped = false;
    let survivor: Transaction | null = null;
    await this.database.write(async () => {
      // Engine fills must not clobber what the user typed or what pairing did in the meantime.
      if (onlyIfStillUnparsed && !(txn.isUnparsed && stillOpen(txn))) { skipped = true; return; }
      await txn.update(t => {
        t.confidence = null; // clears a failed-extraction marker so the filled row can be categorized
        if (fields.amount > 0) t.amount = fields.amount;
        if (fields.merchantRaw) t.merchantRaw = fields.merchantRaw;
        t.direction = fields.direction;
      });
      if (txn.isUnparsed) return; // still no amount: nothing to dedup against
      const at = txn.occurredAt.getTime();
      const found = await this.findDuplicate({ amount: txn.amount, direction: txn.direction, merchantRaw: txn.merchantRaw, upiRefNo: txn.upiRefNo ?? undefined, timestamp: at }, at, srcId(txn.captureChannel, txn.sourcePackage), txn.accountRef, txn.id);
      if (!found) return;
      const into = survivor = found.row;
      const guess: MergedGuess = {
        channel: txn.captureChannel, source: txn.sourcePackage, text: txn.rawCaptureText, entries: entriesOf(txn), amount: txn.amount, direction: txn.direction,
        merchantRaw: txn.merchantRaw, upiRefNo: txn.upiRefNo, occurredAt: at, account: txn.accountRef, names: [into.merchantRaw, txn.merchantRaw],
        took: { ref: false, name: !into.merchantRaw.trim(), account: !into.accountRef && !!txn.accountRef },
      };
      await into.update(t => {
        if (found.guess) t.mergedGuess = JSON.stringify(guess);
        if (t.secondaryCaptureText == null) { t.secondaryCaptureText = txn.rawCaptureText; t.secondaryCaptureChannel = txn.captureChannel; }
        t.captureSources = addEntries(t, entriesOf(txn));
        // Don't lose attribution the placeholder carried.
        if (!t.accountRef && txn.accountRef) { t.accountRef = txn.accountRef; t.accountRefType = txn.accountRefType; }
        if (!t.merchantRaw.trim()) t.merchantRaw = txn.merchantRaw;
      });
      await txn.destroyPermanently();
    });
    if (skipped) return transactionId;
    if (learn) await this.learnFrom(txn, fields);
    const merged = survivor as Transaction | null;
    if (merged) {
      try { await cancelFallback(transactionId); } catch (e) { console.error('fallback cancel failed', e); }
      try { await recomputeForAccounts([txn.accountRef, merged.accountRef], this.database); }
      catch (e) { console.error('balance recompute failed', e); }
      return merged.id;
    }
    // The fill is saved; transfer detection must never make it report failure.
    try {
      await applyDirectMatch(transactionId, { amount: txn.amount, direction: txn.direction, merchantRaw: txn.merchantRaw, timestamp: txn.occurredAt.getTime() }, this.database);
      await runPairMatching(this.database);
      await this.fileRow(transactionId);
    } catch (e) { console.error('transfer detection failed', e); }
    try { await recomputeForAccounts([txn.accountRef], this.database); }
    catch (e) { console.error('balance recompute failed', e); }
    return transactionId;
  }

  /**
   * Repairs payments whose app alert was read as money in: each becomes money out again, merged into the entry another
   * alert made for it, or is filed like a new one. Returns how many. Repeating it changes nothing.
   */
  async fixDirections(): Promise<number> {
    const uncategorizedId = await systemCategoryId('uncategorized', this.database);
    const wrong = (await this.database.collections.get<Transaction>('transactions').query(
      Q.where('capture_channel', 'notification'), Q.where('direction', 'credit'), Q.where('linked_transaction_id', null), Q.where('bill_split_id', null),
    ).fetch()).filter(t => !t.isUnparsed && !t.repayment && directionFromText(t.rawCaptureText) === 'debit');
    for (const t of wrong) {
      await this.database.write(() => t.update(x => { x.categoryId = uncategorizedId; x.status = 'needs_review'; x.isRefund = null; x.refundFor = null; }));
      await this.updateUnparsed(t.id, { amount: t.amount, merchantRaw: t.merchantRaw, direction: 'debit' }, false, false);
    }
    return wrong.length;
  }

  /**
   * Remembers the shape of a filled message (model or user) so the next one from that sender parses without the model,
   * then fills any still-open placeholders that now match. Never fails the fill.
   */
  private async learnFrom(txn: Transaction, fields: { amount: number; merchantRaw: string; direction: 'debit' | 'credit' }): Promise<void> {
    try {
      const channel = txn.captureChannel as CaptureChannel;
      const learned = await this.database.write(() => learnTemplate(this.database, channel, txn.sourcePackage, txn.rawCaptureText, fields));
      if (!learned) return;
      const key = sourceKey(channel, txn.sourcePackage);
      const open = await this.database.collections.get<Transaction>('transactions').query(
        Q.where('status', 'needs_review'), Q.where('merchant_raw', '[unparsed]'), Q.where('capture_channel', channel),
      ).fetch();
      for (const p of open.filter(o => o.id !== txn.id && sourceKey(channel, o.sourcePackage) === key)) {
        const hit = await parseLearned(this.database, channel, p.sourcePackage, p.rawCaptureText, p.occurredAt.getTime());
        if (hit) await this.updateUnparsed(p.id, { amount: hit.amount, merchantRaw: hit.merchantRaw, direction: hit.direction }, true, false);
      }
    } catch (e) { console.error('template learning failed', e); }
  }

  /** Learned-merchant fast path: sets category/status only; the map row already exists (keeps its provenance). */
  async applyLearnedCategory(transactionId: string, categoryId: string, quiet = false): Promise<void> {
    const txn = await this.database.collections.get<Transaction>('transactions').find(transactionId);
    await this.database.write(async () => {
      if (!stillOpen(txn)) return; // changed (paired/categorized) while the batch ran
      await txn.update(t => { t.categoryId = categoryId; t.status = 'categorized'; t.confidence = 1.0; });
    });
    cancelFallback(transactionId).catch(e => console.error('fallback cancel failed', e));
    if (!quiet) await checkOverspend(transactionId, this.database);
  }

  /** Keeps the raw LLM confidence on a row that stays needs_review (also marks it as attempted). */
  async recordConfidence(transactionId: string, confidence: number): Promise<void> {
    const txn = await this.database.collections.get<Transaction>('transactions').find(transactionId);
    await this.database.write(async () => {
      if (!stillOpen(txn)) return;
      await txn.update(t => { t.confidence = confidence; });
    });
  }

  async autoCategorize(transactionId: string, categoryId: string, confidence: number): Promise<void> {
    if (confidence < 0.75) return; // defensive — callers never pass below threshold
    const txns = this.database.collections.get<Transaction>('transactions');
    const txn = await txns.find(transactionId);
    await this.database.write(async () => {
      if (!stillOpen(txn)) return;
      await txn.update(t => {
        t.categoryId = categoryId;
        t.status = 'categorized';
        t.confidence = confidence;
      });
      const map = this.database.collections.get<CategoryMerchantMap>('category_merchant_map');
      const key = normalizeMerchantKey(txn.merchantRaw);
      // Same guard as applyCategory: never learn a ''/unparsed key.
      if (key === '' || txn.isUnparsed) return;
      const existing = await map.query(Q.where('merchant_key', key)).fetch();
      if (existing.length === 0) {
        await map.create(m => { m.merchantKey = key; m.categoryId = categoryId; m.source = 'llm'; });
      }
    });
    await checkOverspend(transactionId, this.database);
  }
}

export const captureService = new CaptureService();
