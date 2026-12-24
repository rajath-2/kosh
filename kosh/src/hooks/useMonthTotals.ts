import { useEffect, useMemo, useState } from 'react';
import { AppState } from 'react-native';
import { Q } from '@nozbe/watermelondb';
import { useDatabase } from '@/db/provider';
import { monthKey, monthRange } from '@/lib/month';
import { budgetTotals } from '@/budgets/BudgetService';
import { monthlySpend, categorySpend } from '@/totals/totals';
import { donutSlices } from '@/totals/donut';
import type Transaction from '@/db/models/Transaction';
import type Category from '@/db/models/Category';
import { observeNeedsReviewCount } from './transactionQueries';
import type Budget from '@/db/models/Budget';

// Columns the totals/rows depend on, so in-place edits (e.g. categorizing) re-emit.
const TXN_COLS = ['category_id', 'amount', 'direction', 'status', 'bill_split_id', 'occurred_at', 'merchant_raw', 'note', 'is_refund'];

/** Live Home data for the selected month. Spend rules live in src/totals. */
export function useMonthTotals() {
  const db = useDatabase();
  const [month, setMonth] = useState(() => monthKey(new Date()));
  const [txns, setTxns] = useState<Transaction[]>([]);
  const [categories, setCategories] = useState<Category[]>([]);
  const [budgets, setBudgets] = useState<Budget[]>([]);
  const [needsReviewCount, setNeedsReviewCount] = useState(0);

  // Kept open past midnight on the last day: follow the calendar, unless the user is browsing another month.
  useEffect(() => {
    let today = monthKey(new Date());
    const sub = AppState.addEventListener('change', s => {
      const now = monthKey(new Date());
      if (s !== 'active' || now === today) return;
      const was = today; today = now;
      setMonth(m => (m === was ? now : m));
    });
    return () => sub.remove();
  }, []);

  useEffect(() => {
    setTxns([]); // don't show the previous month's rows until the new query emits
    const { start, end } = monthRange(month);
    const subs = [
      db.get<Transaction>('transactions').query(Q.where('occurred_at', Q.between(start, end)), Q.sortBy('occurred_at', Q.desc))
        .observeWithColumns(TXN_COLS).subscribe(setTxns),
      db.get<Category>('categories').query().observeWithColumns(['name', 'system_key']).subscribe(setCategories),
      db.get<Budget>('budgets').query().observeWithColumns(['amount', 'month', 'category_id']).subscribe(setBudgets),
      observeNeedsReviewCount(db).subscribe(setNeedsReviewCount),
    ];
    return () => subs.forEach(s => s.unsubscribe());
  }, [db, month]);

  return useMemo(() => {
    const keys = Object.fromEntries(categories.map(c => [c.id, c.systemKey ?? undefined]));
    const names = Object.fromEntries(categories.map(c => [c.id, c.name]));
    const categoryById = Object.fromEntries(categories.map(c => [c.id, c]));
    const budgetByCat = budgetTotals(txns, categories.map(c => c.id), budgets, month, keys);
    const totalBudget = Object.values(budgetByCat).reduce((n, x) => n + x.budget, 0);
    const totalSpent = monthlySpend(txns, month, keys);
    return {
      month, setMonth, categories, categoryById,
      totalSpent, totalBudget: totalBudget || null,
      // Only spending that has a budget counts against it; rent without a budget isn't "over".
      remaining: totalBudget ? Object.values(budgetByCat).reduce((n, x) => n + x.budget - x.spent, 0) : null, // null = no budgets set
      slices: donutSlices(txns, month, keys, names),
      needsReviewCount, recentActivity: txns.slice(0, 5), budgetByCat,
    };
  }, [month, txns, categories, budgets, needsReviewCount]);
}
