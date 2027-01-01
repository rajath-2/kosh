import { Q, type Database } from '@nozbe/watermelondb';
import { database as defaultDatabase } from '@/db';
import type Transaction from '@/db/models/Transaction';
import { recomputeAll } from '@/accounts/BalanceService';
import { runPairMatching } from '@/transfers/TransferService';
import { reconcileImports } from './reconcile';
import { anchorOpeningBalances } from './smsInbox';

const RECENT_MS = 30 * 24 * 60 * 60 * 1000;
const SMS_WAIT_MS = 10 * 60 * 1000; // the bank's SMS usually follows by then and names the account

/** Recent payments known only from an app's notification, which doesn't say which account moved: no balance counts them. */
export const withoutAccount = (db: Database = defaultDatabase) => db.get<Transaction>('transactions').query(
  Q.where('capture_channel', 'notification'), Q.where('account_ref', null), Q.where('account_ref_type', null),
  Q.where('amount', Q.gt(0)), Q.where('bill_split_id', null), Q.where('occurred_at', Q.gte(Date.now() - RECENT_MS)), Q.sortBy('occurred_at', Q.desc),
);
export const isOverdue = (t: Transaction) => t.occurredAt.getTime() <= Date.now() - SMS_WAIT_MS;

/** The user says which account a payment was on; null = none of theirs. A balance stated after the payment stays as stated. */
export async function assignAccount(id: string, accountId: string | null, db: Database = defaultDatabase): Promise<void> {
  if (accountId) await anchorOpeningBalances(db);
  const txn = await db.get<Transaction>('transactions').find(id);
  const assigned = await db.write(async () => {
    if (txn.accountRef) return false; // its SMS arrived meanwhile
    await txn.update(t => { t.accountRef = accountId; t.accountRefType = accountId ? 'own_account' : 'none'; });
    return !!accountId;
  });
  if (!assigned) return;
  await reconcileImports(db, new Set([id]));
  await runPairMatching(db); // it can be one side of a transfer now
  await recomputeAll(db);
}
