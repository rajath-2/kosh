import { Q, Database } from '@nozbe/watermelondb';
import { database as defaultDatabase } from '@/db';
import Transaction from '@/db/models/Transaction';
import CategoryMerchantMap from '@/db/models/CategoryMerchantMap';
import { parseForSource } from './parsers';
import { isDuplicate } from './dedup';
import { normalizeMerchantKey } from './merchantKey';
import { attributeIngestedTransaction, accountForSource } from '@/accounts/OwnAccountService';
import { applyDirectMatch, runPairMatching, systemCategoryId } from '@/transfers/TransferService';
import { recomputeForAccounts } from '@/accounts/BalanceService';
import { applyContactMatch } from '@/contacts/ContactService';
import { checkOverspend } from '@/budgets/OverspendNotifier';
import { maybeShowFallback, cancelFallback } from '@/notifications/FallbackNotifier';
import { ParsedCapture, CaptureChannel } from './types';
import { parseLearned, learnTemplate, sourceKey } from './learnedTemplates';
import { redact } from './redact';

const stillOpen = (t: Transaction) => t.status === 'needs_review' && !t.linkedTransactionId;
const DEDUP_WINDOW_MS = 5 * 60 * 1000;

// capture_sources: one "<source key>|<text hash>" line per capture merged into a row, so any number of copies of one
// payment (bank-app notification, UPI-app notification, SMS) become one row. Hash: djb2, compared only within one source.
const textHash = (s: string) => { let h = 5381; for (let i = 0; i < s.length; i++) h = ((h << 5) + h + s.charCodeAt(i)) | 0; return (h >>> 0).toString(36); };
const srcId = (channel: string, source: string) => `${channel}:${sourceKey(channel, source)}`;
const captureEntry = (channel: string, source: string, text: string) => `${srcId(channel, source)}|${textHash(text)}`;
const entriesOf = (t: Transaction) => t.captureSources?.split('\n') ?? [`${srcId(t.captureChannel, t.sourcePackage)}|`];
const addEntries = (t: Transaction, more: string[]) => [...new Set([...entriesOf(t), ...more])].join('\n');
/** A row takes one capture per source: a second one from the same app/sender is a different payment (unless same UPI ref). */
function heardFrom(t: Transaction, key: string): boolean {
  if (t.captureSources == null && t.secondaryCaptureText != null) return true; // pre-v4 row already holds its one extra copy
  return entriesOf(t).some(e => e.startsWith(key + '|'));
}

export class CaptureService {
  // Optional db so tests can inject a LokiJS database (see src/test/db.ts).
  // Default resolved lazily so importing the module-level singleton never touches `@/db`.
  constructor(private injectedDb?: Database) {}
  private get database(): Database { return this.injectedDb ?? defaultDatabase; }

  /**
   * Converge point for BOTH capture channels (notification + sms).
   * Returns the new row, or null when merged into an existing duplicate.
   */
  async ingest(channel: CaptureChannel, source: string, original: string, timestamp: number): Promise<Transaction | null> {
    // Only the redacted text is ever stored or compared; learned templates were derived from redacted text too.
    const text = redact(original);
    const parsed = parseForSource(source, original, timestamp) ?? await parseLearned(this.database, channel, source, text, timestamp);
    const entry = captureEntry(channel, source, text);
    // Never '' — backups FK-check category_id; needs_review (status) is what marks the row for review.
    const uncategorizedId = await systemCategoryId('uncategorized', this.database);
    const occurredAt = parsed?.timestamp ?? timestamp;
    let mergedInto: Transaction | null = null;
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
      const existing = await this.findDuplicate(parsed, timestamp, srcId(channel, source));
      if (existing) {
        // The incoming capture is discarded: keep its attribution if the survivor has none (never overwrite one).
        const incomingAccount = existing.accountRef ? null : await accountForSource(channel, source, this.database);
        await existing.update(t => {
          if (t.secondaryCaptureText == null) { t.secondaryCaptureText = text; t.secondaryCaptureChannel = channel; }
          t.captureSources = addEntries(t, [entry]);
          if (incomingAccount) { t.accountRef = incomingAccount; t.accountRefType = 'own_account'; }
        });
        if (incomingAccount) mergedInto = existing;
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
    }
    // 3. Source attribution — outside the write block (it opens its own)
    if (created) {
      // Never reject ingest after the row exists.
      try { await attributeIngestedTransaction(created.id, channel, source, this.database); }
      catch (e) { console.error('source attribution failed', e); }
      try {
        const fresh = await this.database.collections.get<Transaction>('transactions').find(created.id);
        await recomputeForAccounts([fresh.accountRef], this.database);
      } catch (e) { console.error('balance recompute failed', e); }
    }
    // Transfer detection: direct match needs the ParsedCapture; pair matching reads DB rows. Never rejects ingest.
    if (created) {
      try {
        if (parsed) await applyDirectMatch(created.id, parsed, this.database);
        await runPairMatching(this.database);
        await applyContactMatch(created.id, this.database);
        await this.fileReceived(created.id);
      } catch (e) { console.error('transfer detection failed', e); }
      // Still needs review after all matching: ask the user. Never rejects ingest.
      try {
        const fresh = await this.database.collections.get<Transaction>('transactions').find(created.id);
        await maybeShowFallback(fresh, this.database);
      } catch (e) { console.error('fallback notification failed', e); }
    }
    return created;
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

  private async findDuplicate(parsed: ParsedCapture | null, timestamp: number, incomingKey: string, excludeId?: string): Promise<Transaction | null> {
    if (!parsed) return null; // unparsed placeholder rows never dedup
    const txns = this.database.collections.get<Transaction>('transactions');
    const candidates = await txns.query(
      Q.where('amount', parsed.amount),
      Q.where('direction', parsed.direction),
      Q.where('occurred_at', Q.between(timestamp - DEDUP_WINDOW_MS, timestamp + DEDUP_WINDOW_MS)),
    ).fetch();
    const copies = (t: Transaction) => entriesOf(t).length + (t.captureSources == null && t.secondaryCaptureText != null ? 1 : 0);
    // Same-looking payments in one window: the row with the fewest copies is the one still waiting for this one.
    return candidates.filter(existing => existing.id !== excludeId
      && (!heardFrom(existing, incomingKey) || (!!parsed.upiRefNo && existing.upiRefNo === parsed.upiRefNo))
      && isDuplicate(
      { amount: existing.amount, direction: existing.direction, merchant_raw: existing.merchantRaw, upi_ref_no: existing.upiRefNo, occurred_at: existing.occurredAt.getTime() },
      parsed,
    )).sort((x, y) => copies(x) - copies(y))[0] ?? null;
  }

  /** Returns false (no-op) for linked or bill-split rows: recategorizing them would break the transfer/split. */
  async applyCategory(transactionId: string, categoryId: string, source: 'notification' | 'app'): Promise<boolean> {
    const txns = this.database.collections.get<Transaction>('transactions');
    const txn = await txns.find(transactionId);
    const applied = await this.database.write(async () => {
      if (txn.linkedTransactionId || txn.billSplitId) return false;
      await txn.update(t => {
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
      if (key === '' || txn.isUnparsed) return true;
      const existing = await map.query(Q.where('merchant_key', key)).fetch();
      if (existing.length > 0) {
        await existing[0].update(m => { m.categoryId = categoryId; m.source = 'user_correction'; });
      } else {
        await map.create(m => { m.merchantKey = key; m.categoryId = categoryId; m.source = 'user_correction'; });
      }
      return true;
    });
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
      survivor = await this.findDuplicate({ amount: txn.amount, direction: txn.direction, merchantRaw: txn.merchantRaw, upiRefNo: txn.upiRefNo ?? undefined, timestamp: at }, at, srcId(txn.captureChannel, txn.sourcePackage), txn.id);
      if (!survivor) return;
      await survivor.update(t => {
        if (t.secondaryCaptureText == null) { t.secondaryCaptureText = txn.rawCaptureText; t.secondaryCaptureChannel = txn.captureChannel; }
        t.captureSources = addEntries(t, entriesOf(txn));
        // Don't lose attribution the placeholder carried.
        if (!t.accountRef && txn.accountRef) { t.accountRef = txn.accountRef; t.accountRefType = txn.accountRefType; }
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
      await this.fileReceived(transactionId);
    } catch (e) { console.error('transfer detection failed', e); }
    try { await recomputeForAccounts([txn.accountRef], this.database); }
    catch (e) { console.error('balance recompute failed', e); }
    return transactionId;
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
  async applyLearnedCategory(transactionId: string, categoryId: string): Promise<void> {
    const txn = await this.database.collections.get<Transaction>('transactions').find(transactionId);
    await this.database.write(async () => {
      if (!stillOpen(txn)) return; // changed (paired/categorized) while the batch ran
      await txn.update(t => { t.categoryId = categoryId; t.status = 'categorized'; t.confidence = 1.0; });
    });
    await checkOverspend(transactionId, this.database);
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
