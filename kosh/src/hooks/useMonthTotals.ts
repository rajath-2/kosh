import { useEffect, useMemo, useState } from 'react';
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
const TXN_COLS = ['category_id', 'amount', 'direction', 'status', 'bill_split_id', 'occurred_at', 'merchant_raw', 'note'];

/** Live Home data for the selected month. Spend rules live in src/totals. */
export function useMonthTotals() {
  const db = useDatabase();
  const [month, setMonth] = useState(() => monthKey(new Date()));
  const [txns, setTxns] = useState<Transaction[]>([]);
  const [categories, setCategories] = useState<Category[]>([]);
  const [budgets, setBudgets] = useState<Budget[]>([]);
  const [needsReviewCount, setNeedsReviewCount] = useState(0);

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
      remaining: totalBudget ? totalBudget - totalSpent : null, // null = no budgets set
      slices: donutSlices(txns, month, keys, names),
      needsReviewCount, recentActivity: txns.slice(0, 5), budgetByCat,
    };
  }, [month, txns, categories, budgets, needsReviewCount]);
}
