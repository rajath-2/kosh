import { Q, Database } from '@nozbe/watermelondb';
import { database as defaultDatabase } from '@/db';
import Transaction from '@/db/models/Transaction';
import Category from '@/db/models/Category';
import OwnAccount from '@/db/models/OwnAccount';
import { ParsedCapture } from '@/capture/types';
import { tryDirectMatch } from './directMatch';
import { findPair } from './PairMatcher';
import { cancelFallback } from '@/notifications/FallbackNotifier';

export const PAIR_WINDOW_MS = 5 * 60 * 1000;

export async function systemCategoryId(systemKey: string, db: Database = defaultDatabase): Promise<string> {
  const cat = await db.get<Category>('categories').query(Q.where('system_key', systemKey)).fetch();
  if (!cat[0]) throw new Error(`system category missing: ${systemKey}`);
  return cat[0].id;
}

/** Direct match while the ParsedCapture is in hand. Sets category/status only — never account_ref. Returns true on match. */
export async function applyDirectMatch(transactionId: string, parsed: ParsedCapture, db: Database = defaultDatabase): Promise<boolean> {
  const own = await db.get<OwnAccount>('own_accounts').query().fetch();
  const txn = await db.get<Transaction>('transactions').find(transactionId);
  if (!tryDirectMatch(parsed, own, txn.accountRef)) return false;
  const internalId = await systemCategoryId('internal_transfer', db);
  await db.write(async () => {
    await txn.update(t => { t.categoryId = internalId; t.status = 'categorized'; });
  });
  await cancelFallbacks([transactionId]);
  return true;
}

/**
 * Idempotent: linked rows never re-pair. Candidates include direct-matched (internal_transfer, unlinked) rows so
 * their other leg can still pair. Query + pairing run INSIDE the write so concurrent runs serialize.
 * Balances are Task 18's.
 */
export async function runPairMatching(db: Database = defaultDatabase): Promise<void> {
  const txns = db.get<Transaction>('transactions');
  const internalId = await systemCategoryId('internal_transfer', db);
  const receivedId = await systemCategoryId('money_received', db);
  const linked: string[] = [];
  await db.write(async () => {
    // Money Received rows stay candidates: a transfer's credit leg is filed there until its debit leg arrives.
    const candidates = await txns.query(
      Q.where('account_ref_type', 'own_account'),
      Q.where('linked_transaction_id', null),
      Q.where('not_transfer', Q.notEq(true)),
      Q.or(Q.where('status', 'needs_review'), Q.where('category_id', Q.oneOf([internalId, receivedId]))),
    ).fetch();
    const byId = new Map(candidates.map(t => [t.id, t]));
    const rows = candidates.map(t => ({
      id: t.id, amount: t.amount, direction: t.direction, accountRef: t.accountRef,
      accountRefType: t.accountRefType, linkedTransactionId: null as string | null,
      occurredAt: t.occurredAt.getTime(), upiRefNo: t.upiRefNo,
    }));
    const updates: Transaction[] = [];
    for (let pair = findPair(rows, PAIR_WINDOW_MS); pair; pair = findPair(rows, PAIR_WINDOW_MS)) {
      const { debitId, creditId } = pair;
      updates.push(
        byId.get(debitId)!.prepareUpdate(t => { t.categoryId = internalId; t.status = 'categorized'; t.linkedTransactionId = creditId; }),
        byId.get(creditId)!.prepareUpdate(t => { t.categoryId = internalId; t.status = 'categorized'; t.linkedTransactionId = debitId; }),
      );
      linked.push(debitId, creditId);
      for (const r of rows) if (r.id === debitId) r.linkedTransactionId = creditId; else if (r.id === creditId) r.linkedTransactionId = debitId;
    }
    if (updates.length) await db.batch(...updates); // one save, one redraw
  });
  await cancelFallbacks(linked);
}

// Linked rows no longer need review; a stale notification would only be dismissed as 'stale' on press.
async function cancelFallbacks(ids: string[]): Promise<void> {
  for (const id of ids) {
    try { await cancelFallback(id); } catch (e) { console.error('fallback cancel failed', e); }
  }
}

// Bank SMS for the two legs can arrive hours apart; a manual mark searches this far for the other leg.
export const MANUAL_PAIR_WINDOW_MS = 3 * 24 * 60 * 60 * 1000;

/**
 * User says "this is a transfer between my accounts". Marks the row internal_transfer and links the closest unlinked
 * opposite leg (same amount, another own account, within MANUAL_PAIR_WINDOW_MS) whatever it was categorized as.
 * Returns 'paired' | 'single', or null when refused (bill-split row or already linked).
 */
export async function markAsTransfer(id: string, db: Database = defaultDatabase): Promise<'paired' | 'single' | null> {
  const txns = db.get<Transaction>('transactions');
  const internalId = await systemCategoryId('internal_transfer', db);
  let linked: string[] = [];
  const result = await db.write(async () => {
    const txn = await txns.find(id);
    if (txn.linkedTransactionId || txn.billSplitId || txn.sourcePackage === 'bill_split' || txn.repayment) return null;
    const mark = (t: Transaction, other: string | null) => t.prepareUpdate(x => {
      x.categoryId = internalId; x.status = 'categorized'; x.confidence = 1; x.linkedTransactionId = other; x.notTransfer = null; x.isRefund = null;
    });
    let other: Transaction | undefined;
    if (txn.accountRefType === 'own_account' && txn.accountRef) {
      const at = txn.occurredAt.getTime();
      const opposite = await txns.query(
        Q.where('direction', txn.direction === 'debit' ? 'credit' : 'debit'), Q.where('amount', txn.amount),
        Q.where('account_ref_type', 'own_account'), Q.where('linked_transaction_id', null), Q.where('bill_split_id', null),
        Q.where('occurred_at', Q.between(at - MANUAL_PAIR_WINDOW_MS, at + MANUAL_PAIR_WINDOW_MS)),
      ).fetch();
      // Only one row has txn's direction, so any pair found includes txn.
      const row = (t: Transaction) => ({ id: t.id, amount: t.amount, direction: t.direction, accountRef: t.accountRef,
        accountRefType: t.accountRefType, linkedTransactionId: null, occurredAt: t.occurredAt.getTime() });
      const pair = findPair([txn, ...opposite].map(row), MANUAL_PAIR_WINDOW_MS);
      other = pair ? opposite.find(t => t.id === (pair.debitId === id ? pair.creditId : pair.debitId)) : undefined;
    }
    await db.batch(mark(txn, other?.id ?? null), ...(other ? [mark(other, id)] : []));
    linked = other ? [id, other.id] : [id];
    return other ? 'paired' as const : 'single' as const;
  });
  await cancelFallbacks(linked);
  return result;
}

/** Undoes a wrong transfer mark: both legs unlinked; a credit leg becomes Money Received, a debit goes back to review. */
export async function unmarkTransfer(id: string, db: Database = defaultDatabase): Promise<void> {
  const txns = db.get<Transaction>('transactions');
  const internalId = await systemCategoryId('internal_transfer', db);
  const uncategorizedId = await systemCategoryId('uncategorized', db);
  const receivedId = await systemCategoryId('money_received', db);
  await db.write(async () => {
    const txn = await txns.find(id);
    if (txn.categoryId !== internalId) return;
    const other = txn.linkedTransactionId ? await txns.find(txn.linkedTransactionId).catch(() => null) : null;
    await db.batch(...[txn, ...(other && other.categoryId === internalId ? [other] : [])].map(t => t.prepareUpdate(x => {
      const credit = x.direction === 'credit';
      x.categoryId = credit ? receivedId : uncategorizedId; x.status = credit ? 'categorized' : 'needs_review'; x.confidence = null; x.linkedTransactionId = null; x.notTransfer = true;
    })));
  });
}
