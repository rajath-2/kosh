import { monthKey, shiftMonth } from '@/lib/month';
import { categorySpend, isSpend, monthlySpend, type SystemKeyById, type TotalsRow } from '@/totals/totals';

export type TrendRow = TotalsRow;
export const TREND_MONTHS = 6;

/** Oldest-to-newest month keys ending at `now`'s month. */
export const trendMonths = (now: Date, months = TREND_MONTHS): string[] =>
  Array.from({ length: months }, (_, i) => shiftMonth(monthKey(now), i - months + 1));

/** Spend rules live in src/totals (includes needs_review; excludes transfers/settlements/bill captures); money_sent is also tracked separately. */
export function monthlyTotals(txns: TrendRow[], months: number, now: Date, keys: SystemKeyById): { [month: string]: { total: number; moneySent: number } } {
  const out: { [month: string]: { total: number; moneySent: number } } = {};
  for (const m of trendMonths(now, months)) {
    out[m] = {
      total: monthlySpend(txns, m, keys),
      moneySent: txns.filter(t => monthKey(t.occurredAt) === m && isSpend(t, keys) && keys[t.categoryId] === 'money_sent').reduce((s, t) => s + t.amount, 0),
    };
  }
  return out;
}

/** Per-category series (categorized rows only), one value per month. */
export const categorySeries = (txns: TrendRow[], categoryId: string, months: string[], keys: SystemKeyById): number[] =>
  months.map(m => categorySpend(txns, categoryId, m, keys));
