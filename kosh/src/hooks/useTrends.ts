import { useEffect, useMemo, useState } from 'react';
import { Q } from '@nozbe/watermelondb';
import { useDatabase } from '@/db/provider';
import { monthRange } from '@/lib/month';
import { trendMonths } from '@/trends/TrendsService';
import type Transaction from '@/db/models/Transaction';
import type Category from '@/db/models/Category';

const TXN_COLS = ['category_id', 'amount', 'direction', 'status', 'bill_split_id', 'occurred_at', 'note'];

/** Live transactions for the trailing 6 months plus categories. */
export function useTrends() {
  const db = useDatabase();
  // One anchor drives both the month list and the totals keys; shortcut: fixed at mount, a screen left open across a month boundary stays on the old window.
  const now = useMemo(() => new Date(), []);
  const months = useMemo(() => trendMonths(now), [now]);
  const [seen, setSeen] = useState({ txns: false, cats: false });
  const loaded = seen.txns && seen.cats; // both emitted, so system-category keys are known before totals are trusted
  const [txns, setTxns] = useState<Transaction[]>([]);
  const [categories, setCategories] = useState<Category[]>([]);
  useEffect(() => {
    const start = monthRange(months[0]).start, end = monthRange(months[months.length - 1]).end;
    const subs = [
      db.get<Transaction>('transactions').query(Q.where('occurred_at', Q.between(start, end))).observeWithColumns(TXN_COLS).subscribe(t => { setTxns(t); setSeen(s => (s.txns ? s : { ...s, txns: true })); }),
      db.get<Category>('categories').query().observeWithColumns(['name', 'system_key']).subscribe(cs => { setCategories(cs); setSeen(s => (s.cats ? s : { ...s, cats: true })); }),
    ];
    return () => subs.forEach(s => s.unsubscribe());
  }, [db, months]);
  return { now, months, txns, categories, loaded };
}
