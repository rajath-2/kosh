import { useEffect, useState } from 'react';
import { Q } from '@nozbe/watermelondb';
import { useDatabase } from '@/db/provider';
import type Transaction from '@/db/models/Transaction';
import type OwnAccount from '@/db/models/OwnAccount';
import { monthBalance, startingBalance } from '@/accounts/BalanceService';
import { monthRange } from '@/lib/month';
import { systemCategoryId } from '@/transfers/TransferService';

/** Total balance across your accounts at the end of `month` (YYYY-MM; today for the current month) and that month's peak, live; undefined until loaded or with no accounts. */
export function useMonthBalance(accounts: OwnAccount[], month: string): { balance: number; peak: number } | undefined {
  const db = useDatabase();
  const [rows, setRows] = useState<Transaction[] | null>(null);
  const [transferId, setTransferId] = useState<string | null>(null);
  useEffect(() => { systemCategoryId('internal_transfer', db).then(setTransferId, () => {}); }, [db]);
  useEffect(() => {
    const sub = db.get<Transaction>('transactions').query(Q.where('account_ref_type', 'own_account'))
      .observeWithColumns(['amount', 'direction', 'occurred_at', 'account_ref', 'category_id']).subscribe(setRows);
    return () => sub.unsubscribe();
  }, [db]);
  if (!rows || accounts.length === 0) return undefined;
  const ids = new Set(accounts.map(a => a.id));
  const opening = accounts.reduce((s, a) => s + startingBalance(a, rows.filter(r => r.accountRef === a.id)), 0);
  const { start, end } = monthRange(month);
  return monthBalance(
    rows.filter(r => r.accountRef && ids.has(r.accountRef)).map(r => ({ direction: r.direction, amount: r.amount, occurredAt: r.occurredAt.getTime(), transfer: r.categoryId === transferId })),
    opening, start, end,
  );
}
