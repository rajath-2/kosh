import { Q, type Database } from '@nozbe/watermelondb';
import { database as defaultDatabase } from '@/db';
import type OwnAccount from '@/db/models/OwnAccount';
import type Transaction from '@/db/models/Transaction';

/**
 * Total balance (paise) at the end of [monthStart, monthEnd] and the highest it reached inside it: replays the ledger in
 * time order from the summed opening balances. The balance the month started with counts, so a month of only spending
 * peaks on day one. Transfer legs move the balance but never set the peak: the credit leg often lands before the
 * debit leg, which would briefly double-count the money.
 */
export function monthBalance(txns: { direction: 'debit' | 'credit'; amount: number; occurredAt: number; transfer?: boolean }[], opening: number, monthStart: number, monthEnd = Infinity): { balance: number; peak: number } {
  const sorted = [...txns].sort((x, y) => x.occurredAt - y.occurredAt);
  let running = opening, i = 0;
  for (; i < sorted.length && sorted[i].occurredAt < monthStart; i++) running += sorted[i].direction === 'credit' ? sorted[i].amount : -sorted[i].amount;
  let peak = running;
  for (; i < sorted.length && sorted[i].occurredAt <= monthEnd; i++) { running += sorted[i].direction === 'credit' ? sorted[i].amount : -sorted[i].amount; if (!sorted[i].transfer) peak = Math.max(peak, running); }
  return { balance: running, peak: Math.max(peak, running) };
}

export function computeBalance(txns: { direction: 'debit' | 'credit'; amount: number }[], opening = 0): number {
  return txns.reduce((sum, t) => sum + (t.direction === 'credit' ? t.amount : -t.amount), opening);
}

/**
 * What the account held before its first row. The user gives the opening balance as it stands on the day the account is
 * added; once older SMS are imported (openingAt set), rows from before that day are already inside it.
 */
export function startingBalance(acc: { openingBalance: number | null; openingAt: Date | null }, rows: { direction: 'debit' | 'credit'; amount: number; occurredAt: Date }[]): number {
  const from = acc.openingAt?.getTime();
  return (acc.openingBalance ?? 0) - (from ? computeBalance(rows.filter(r => r.occurredAt.getTime() < from)) : 0);
}

// Self-healing: recompute from the ledger, never incremental. Takes ACCOUNT ids (rows' account_ref).
// Excluded-from-spend rows (internal_transfer, settlement) still count: the money really moved.
export async function recomputeForAccounts(accountIds: (string | null | undefined)[], db: Database = defaultDatabase): Promise<void> {
  const ids = [...new Set(accountIds.filter((i): i is string => !!i))];
  if (!ids.length) return;
  const accounts = db.get<OwnAccount>('own_accounts');
  const txns = db.get<Transaction>('transactions');
  await db.write(async () => {
    for (const id of ids) {
      const rows = await txns.query(Q.where('account_ref', id), Q.where('account_ref_type', 'own_account')).fetch();
      const acc = await accounts.find(id);
      await acc.update(a => {
        a.currentBalance = computeBalance(rows, startingBalance(a, rows));
        a.balanceUpdatedAt = new Date();
      });
    }
  });
}

export async function recomputeAll(db: Database = defaultDatabase): Promise<void> {
  const accounts = await db.get<OwnAccount>('own_accounts').query().fetch();
  await recomputeForAccounts(accounts.map(a => a.id), db);
}
