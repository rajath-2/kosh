import { Q, type Database } from '@nozbe/watermelondb';
import { database as defaultDatabase } from '@/db';
import type Transaction from '@/db/models/Transaction';
import type Category from '@/db/models/Category';
import { recomputeForAccounts } from '@/accounts/BalanceService';
import { cancelFallback } from '@/notifications/FallbackNotifier';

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

export const BILL_SPLIT_DELETE_REFUSAL = "This entry belongs to a bill split and can't be deleted on its own.";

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
  const refusal = await db.write(async () => {
    const txn = await txns.find(id);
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
  try { await cancelFallback(id); } catch (e) { console.error('fallback cancel failed', e); }
  // The row is gone; a stale balance self-heals on the next recompute, so never report failure.
  try { await recomputeForAccounts(accounts, db); } catch (e) { console.error('balance recompute failed', e); }
  return null;
}
