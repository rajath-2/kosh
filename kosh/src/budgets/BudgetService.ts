import { Q, type Database } from '@nozbe/watermelondb';
import { monthRange } from '@/lib/month';
import { database as defaultDatabase } from '@/db';
import type Transaction from '@/db/models/Transaction';
import type Budget from '@/db/models/Budget';
import type Category from '@/db/models/Category';
import { categorySpend, type SystemKeyById, type TotalsRow } from '@/totals/totals';

export const computeSpent = (txns: TotalsRow[], categoryId: string, month: string, systemKeyById: SystemKeyById = {}): number =>
  categorySpend(txns, categoryId, month, systemKeyById);

export function budgetProgress(spent: number, budget: number): { pct: number; over: boolean } {
  if (budget <= 0) return { pct: 0, over: false };
  return { pct: Math.max(0, Math.min(100, Math.round((spent / budget) * 100))), over: spent > budget };
}

/** Single source for the warning threshold (bar color and alert). */
export const WARN_RATIO = 0.85;

/** Single predicate for bar color and alerts, on raw values: warning at >= WARN_RATIO, over only when spent > budget. */
export function budgetLevel(spent: number, budget: number): 'ok' | 'warning' | 'over' {
  if (budget <= 0) return 'ok';
  if (spent > budget) return 'over';
  return spent / budget >= WARN_RATIO ? 'warning' : 'ok';
}

/** Budget in force for a month: the latest one at or before it (YYYY-MM sorts lexicographically). */
export function budgetFor(budgets: Pick<Budget, 'categoryId' | 'month' | 'amount'>[], categoryId: string, month: string): number | null {
  const mine = budgets.filter(b => b.categoryId === categoryId && b.month <= month).sort((a, b) => b.month.localeCompare(a.month));
  return mine.length ? mine[0].amount : null;
}

/** Spent/budget per category that has a budget in force for the month (shared by Home and the overspend notifier). */
export function budgetTotals(
  txns: TotalsRow[], categoryIds: Iterable<string>, budgets: Pick<Budget, 'categoryId' | 'month' | 'amount'>[], month: string, keys: SystemKeyById,
): { [categoryId: string]: { spent: number; budget: number } } {
  const out: { [k: string]: { spent: number; budget: number } } = {};
  for (const id of new Set(categoryIds)) {
    const budget = budgetFor(budgets, id, month);
    if (budget !== null && budget > 0) out[id] = { spent: computeSpent(txns, id, month, keys), budget };
  }
  return out;
}

/** Rows a month's spending is made of: what happened in it, and later refunds of its payments. */
export const inSpendMonth = (month: string) => {
  const { start, end } = monthRange(month);
  return Q.or(Q.where('occurred_at', Q.between(start, end)), Q.where('refund_for', Q.between(start, end)));
};

export async function getSystemKeyById(db: Database): Promise<SystemKeyById> {
  const cats = await db.get<Category>('categories').query().fetch();
  return Object.fromEntries(cats.map(c => [c.id, c.systemKey ?? undefined]));
}

export async function getMonthlyBudgetTotals(month: string, db: Database = defaultDatabase): Promise<{ [categoryId: string]: { spent: number; budget: number } }> {
  const txns = await db.get<Transaction>('transactions').query(inSpendMonth(month)).fetch();
  const budgets = await db.get<Budget>('budgets').query().fetch();
  const keys = await getSystemKeyById(db);
  return budgetTotals(txns, budgets.map(b => b.categoryId), budgets, month, keys);
}

/** Sets the budget for exactly this month (later months inherit it until overridden). */
export async function setBudget(categoryId: string, month: string, amount: number, db: Database = defaultDatabase): Promise<void> {
  const col = db.get<Budget>('budgets');
  const all = await col.query().fetch();
  const existing = all.find(b => b.categoryId === categoryId && b.month === month);
  await db.write(async () => {
    if (existing) await existing.update(b => { b.amount = amount; });
    else await col.create(b => { b.categoryId = categoryId; b.month = month; b.amount = amount; });
  });
}
