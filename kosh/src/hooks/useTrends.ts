import { useCallback, useEffect, useMemo, useState } from 'react';
import { AppState } from 'react-native';
import { useFocusEffect } from 'expo-router';
import { Q } from '@nozbe/watermelondb';
import { useDatabase } from '@/db/provider';
import { monthKey, monthRange } from '@/lib/month';
import { trendMonths } from '@/trends/TrendsService';
import type Transaction from '@/db/models/Transaction';
import type Category from '@/db/models/Category';
import type Budget from '@/db/models/Budget';

const TXN_COLS = ['category_id', 'amount', 'direction', 'status', 'bill_split_id', 'occurred_at', 'note', 'merchant_raw', 'is_refund', 'refund_for'];

/** Live transactions for the trailing 6 months, plus categories and budgets. */
export function useTrends() {
  const db = useDatabase();
  // Re-read the date whenever the screen or app comes back, so a screen left open across midnight or a month boundary moves on.
  const [now, setNow] = useState(() => new Date());
  const refresh = useCallback(() => setNow(n => (n.toDateString() === new Date().toDateString() ? n : new Date())), []);
  useFocusEffect(refresh);
  useEffect(() => {
    const sub = AppState.addEventListener('change', s => { if (s === 'active') refresh(); });
    return () => sub.remove();
  }, [refresh]);
  const key = monthKey(now);
  const months = useMemo(() => trendMonths(new Date(monthRange(key).start)), [key]); // only a new month re-subscribes
  const [seen, setSeen] = useState({ txns: false, cats: false });
  const loaded = seen.txns && seen.cats; // both emitted, so system-category keys are known before totals are trusted
  const [txns, setTxns] = useState<Transaction[]>([]);
  const [categories, setCategories] = useState<Category[]>([]);
  const [budgets, setBudgets] = useState<Budget[]>([]);
  useEffect(() => {
    const start = monthRange(months[0]).start, end = monthRange(months[months.length - 1]).end;
    const subs = [
      db.get<Transaction>('transactions').query(Q.where('occurred_at', Q.between(start, end))).observeWithColumns(TXN_COLS).subscribe(t => { setTxns(t); setSeen(s => (s.txns ? s : { ...s, txns: true })); }),
      db.get<Category>('categories').query().observeWithColumns(['name', 'system_key']).subscribe(cs => { setCategories(cs); setSeen(s => (s.cats ? s : { ...s, cats: true })); }),
      db.get<Budget>('budgets').query().observeWithColumns(['amount', 'month']).subscribe(setBudgets),
    ];
    return () => subs.forEach(s => s.unsubscribe());
  }, [db, months]);
  return { now, months, txns, categories, budgets, loaded };
}
