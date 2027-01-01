import { Q, type Database } from '@nozbe/watermelondb';
import { database as defaultDatabase } from '@/db';
import type Transaction from '@/db/models/Transaction';
import type Category from '@/db/models/Category';
import { recomputeForAccounts } from '@/accounts/BalanceService';
import { cancelFallback } from '@/notifications/FallbackNotifier';
import { checkOverspend } from '@/budgets/OverspendNotifier';
import { undoRepayment } from '@/receivables/RepaymentService';
import { exactEntriesOf } from '@/capture/captureEntry';
import { rememberDeleted } from '@/capture/deletedCaptures';

/** Your own note on a transaction ("coffee powder"); blank clears it. Any row can carry one, locked or not. */
export async function setNote(id: string, note: string, db: Database = defaultDatabase): Promise<void> {
  const txn = await db.get<Transaction>('transactions').find(id);
  await db.write(async () => { await txn.update(t => { t.note = note.trim() || null; }); });
}

/** Names the other side of a payment whose capture didn't (some UPI credit SMS name nobody). Blank leaves it unnamed. */
export async function setMerchantName(id: string, name: string, db: Database = defaultDatabase): Promise<void> {
  const txn = await db.get<Transaction>('transactions').find(id);
  await db.write(async () => { await txn.update(t => { t.merchantRaw = name.trim(); }); });
}

export const BILL_SPLIT_DELETE_REFUSAL = "This entry belongs to a bill split and can't be deleted on its own. Undo the split instead.";

export interface TransactionEdit { amount: number; merchantRaw: string; occurredAt: Date; accountRef: string | null }

/** Why this row can't be edited, or null when it can. Its amount and account are tied to another entry. */
export function editRefusal(t: Transaction): string | null {
  if (t.billSplitId || t.sourcePackage === 'bill_split') return 'This entry belongs to a bill split. Undo the split to change it.';
  if (t.linkedTransactionId) return 'This entry is paired with your other account. Choose "Not a transfer" first to change it.';
  if (t.repayment) return 'This entry is recorded as a repayment. Undo the repayment first to change it.';
  return null;
}

/**
 * Corrects what a capture or manual entry got wrong. Throws with a message for the user when it can't be saved.
 * `onAccepted` runs once the edit passed its checks: storing it then redraws every list, over a second on a phone.
 */
export async function editTransaction(id: string, e: TransactionEdit, db: Database = defaultDatabase, onAccepted?: () => void): Promise<void> {
  if (!Number.isSafeInteger(e.amount) || e.amount <= 0) throw new Error('Enter an amount greater than zero.');
  if (e.occurredAt.getTime() > Date.now()) throw new Error("The date can't be in the future.");
  let before: string | null = null;
  await db.write(async () => {
    const txn = await db.get<Transaction>('transactions').find(id);
    const refusal = editRefusal(txn);
    if (refusal) throw new Error(refusal);
    before = txn.accountRef;
    // Refunds follow the payment they are for to its new date.
    const refunds = txn.direction === 'debit' ? await db.get<Transaction>('transactions').query(Q.where('refund_for', txn.occurredAt.getTime()), Q.where('category_id', txn.categoryId)).fetch() : [];
    onAccepted?.();
    await db.batch(...refunds.map(r => r.prepareUpdate(t => { t.refundFor = e.occurredAt; })), txn.prepareUpdate(t => {
      t.amount = e.amount; t.merchantRaw = e.merchantRaw.trim(); t.occurredAt = e.occurredAt;
      t.accountRef = e.accountRef; t.accountRefType = e.accountRef ? 'own_account' : null;
    }));
  });
  try { await recomputeForAccounts([before, e.accountRef], db); } catch (err) { console.error('balance recompute failed', err); }
  await checkOverspend(id, db);
}

const REFUND_WINDOW_MS = 90 * 24 * 60 * 60 * 1000;

/** Payments this credit could be a refund of, or a friend's share of: at least as big, in the 90 days before it, latest first. */
export async function refundablePayments(credit: Transaction, db: Database = defaultDatabase): Promise<Transaction[]> {
  const at = credit.occurredAt.getTime();
  const cats = await db.get<Category>('categories').query(Q.where('system_key', null)).fetch();
  return db.get<Transaction>('transactions').query(
    Q.where('direction', 'debit'), Q.where('status', 'categorized'), Q.where('amount', Q.gte(credit.amount)),
    Q.where('category_id', Q.oneOf(cats.map(c => c.id))), Q.where('bill_split_id', null),
    Q.where('occurred_at', Q.between(at - REFUND_WINDOW_MS, at)), Q.sortBy('occurred_at', Q.desc),
  ).fetch();
}

/**
 * Files received money as a refund: it lowers what you spent in that category instead of counting as income, in the month
 * of the payment it is for. Without that payment's date it counts in the month it arrived.
 */
export async function markRefund(id: string, of: { categoryId: string; occurredAt?: Date }, db: Database = defaultDatabase): Promise<void> {
  await db.write(async () => {
    const txn = await db.get<Transaction>('transactions').find(id);
    const category = await db.get<Category>('categories').find(of.categoryId);
    if (txn.direction !== 'credit' || category.systemKey || editRefusal(txn)) throw new Error("This entry can't be marked as a refund.");
    await txn.update(t => { t.categoryId = of.categoryId; t.status = 'categorized'; t.isRefund = true; t.refundFor = of.occurredAt ?? null; });
  });
  try { await cancelFallback(id); } catch (e) { console.error('fallback cancel failed', e); }
}

/**
 * Deletes one transaction. Returns null on success, or a user-facing refusal message.
 * Bill-split rows (reconciled original, synthetic adjustment/settlements) are refused: deleting one would break the split.
 * The other leg of a paired transfer is unlinked; if it was an internal transfer, a credit becomes Money Received and a debit goes back to needs_review.
 */
export async function deleteTransaction(id: string, db: Database = defaultDatabase): Promise<string | null> {
  const txns = db.get<Transaction>('transactions');
  const cats = await db.get<Category>('categories').query().fetch();
  const keyOf = (categoryId: string) => cats.find(c => c.id === categoryId)?.systemKey ?? null;
  const uncategorizedId = cats.find(c => c.systemKey === 'uncategorized')?.id;
  const receivedId = cats.find(c => c.systemKey === 'money_received')?.id;
  let accounts: (string | null)[] = [];
  let captures: string[] = [];
  if ((await txns.find(id)).repayment) await undoRepayment(id, db); // they owe it again
  const refusal = await db.write(async () => {
    const txn = await txns.find(id);
    captures = exactEntriesOf(txn);
    const others = await txns.query(Q.where('linked_transaction_id', id)).fetch();
    if (txn.linkedTransactionId && !others.some(o => o.id === txn.linkedTransactionId)) {
      const other = await txns.find(txn.linkedTransactionId).catch(() => null);
      if (other) others.push(other);
    }
    if (txn.billSplitId || txn.sourcePackage === 'bill_split' || [txn, ...others].some(t => keyOf(t.categoryId) === 'settlement')) return BILL_SPLIT_DELETE_REFUSAL;
    await db.batch(
      ...others.map(o => o.prepareUpdate(t => {
        t.linkedTransactionId = null;
        if (keyOf(t.categoryId) === 'internal_transfer' && t.direction === 'credit' && receivedId) {
          t.categoryId = receivedId; t.status = 'categorized'; t.confidence = null;
        } else if (keyOf(t.categoryId) === 'internal_transfer' && uncategorizedId) {
          t.categoryId = uncategorizedId; t.status = 'needs_review'; t.confidence = null;
        }
      })),
      txn.prepareDestroyPermanently(),
    );
    accounts = [txn.accountRef, ...others.map(o => o.accountRef)];
    return null;
  });
  if (refusal) return refusal;
  try { await rememberDeleted(captures); } catch (e) { console.error('remembering deleted capture failed', e); }
  try { await cancelFallback(id); } catch (e) { console.error('fallback cancel failed', e); }
  // The row is gone; a stale balance self-heals on the next recompute, so never report failure.
  try { await recomputeForAccounts(accounts, db); } catch (e) { console.error('balance recompute failed', e); }
  return null;
}
