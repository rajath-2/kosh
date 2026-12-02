import { monthKey, shiftMonth } from '@/lib/month';
import { categorySpend, isSpend, monthlySpend, type SystemKeyById, type TotalsRow } from '@/totals/totals';
import { normalizeMerchantKey } from '@/capture/merchantKey';

export type TrendRow = TotalsRow;
export const TREND_MONTHS = 6;
const MIN_SHOWN = 3;

/** Oldest-to-newest month keys ending at `now`'s month. */
export const trendMonths = (now: Date, months = TREND_MONTHS): string[] =>
  Array.from({ length: months }, (_, i) => shiftMonth(monthKey(now), i - months + 1));

/** The window without the empty months before tracking started (any transaction counts), keeping at least MIN_SHOWN. */
export function activeMonths(months: string[], txns: TrendRow[]): string[] {
  const used = new Set(txns.map(t => monthKey(t.occurredAt)));
  const first = months.findIndex(m => used.has(m));
  return months.slice(Math.min(first < 0 ? months.length : first, months.length - MIN_SHOWN));
}

/** Per-category series (categorized rows only), one value per month. */
export const categorySeries = (txns: TrendRow[], categoryId: string, months: string[], keys: SystemKeyById): number[] =>
  months.map(m => categorySpend(txns, categoryId, m, keys));

const daysIn = (month: string) => { const [y, m] = month.split('-').map(Number); return new Date(y, m, 0).getDate(); };
// shortcut: a forecast from the first few days is mostly noise (rent on the 1st ×30); a fixed cut-off rather than anything smarter.
const FORECAST_FROM_DAY = 7;

export interface MonthDetail<T> {
  total: number; prevTotal: number;
  prevToDate: number | null; // current month only: last month's spend up to the same day, a fair comparison mid-month
  avg: number | null;       // mean of the window's other full months that had spend; null when none did
  perDay: number;           // over days elapsed for the current month, the whole month otherwise
  forecast: number | null;  // current month only, from day FORECAST_FROM_DAY: this pace carried to month end
  income: number;           // credits, minus transfers between own accounts and bill-split settlements
  count: number;
  cats: { id: string; amount: number; pct: number; delta: number }[]; // categorized spend, biggest first; delta vs the same span of last month
  uncategorized: number;    // needs_review spend: in the total, in no category yet
  biggest: T[];
  merchants: { key: string; name: string; total: number; count: number }[]; // biggest total first; unnamed payments left out
}

/** Everything the Trends month card shows for `month`, by the same spend rules as the totals. */
export function monthDetail<T extends TrendRow & { merchantRaw?: string }>(txns: T[], month: string, months: string[], now: Date, keys: SystemKeyById, top = 5): MonthDetail<T> {
  const prev = shiftMonth(month, -1);
  const inMonth = txns.filter(t => monthKey(t.occurredAt) === month);
  const spends = inMonth.filter(t => isSpend(t, keys));
  const total = spends.reduce((s, t) => s + t.amount, 0);
  const current = month === monthKey(now);
  const others = months.filter(m => m !== month && m !== monthKey(now)).map(m => monthlySpend(txns, m, keys)).filter(v => v > 0); // a partial month would drag the average down
  const days = current ? now.getDate() : daysIn(month);
  // Last month's rows to compare against: all of it, or up to the same day while this month is still running.
  const before = txns.filter(t => monthKey(t.occurredAt) === prev && (!current || t.occurredAt.getDate() <= days));
  const cats = [...new Set(spends.map(t => t.categoryId))]
    .map(id => ({ id, amount: categorySpend(txns, id, month, keys) }))
    .filter(x => x.amount > 0)
    .map(x => ({ ...x, pct: x.amount / total, delta: x.amount - categorySpend(before, x.id, prev, keys) }))
    .sort((a, b) => b.amount - a.amount);
  return {
    total, prevTotal: monthlySpend(txns, prev, keys),
    prevToDate: current ? monthlySpend(before, prev, keys) : null,
    avg: others.length ? others.reduce((s, v) => s + v, 0) / others.length : null,
    perDay: total / days,
    forecast: current && days >= FORECAST_FROM_DAY && days < daysIn(month) ? (total / days) * daysIn(month) : null,
    income: inMonth.filter(t => t.direction === 'credit' && keys[t.categoryId] !== 'internal_transfer' && keys[t.categoryId] !== 'settlement').reduce((s, t) => s + t.amount, 0),
    count: spends.length, cats,
    uncategorized: spends.filter(t => t.status === 'needs_review').reduce((s, t) => s + t.amount, 0),
    biggest: [...spends].sort((a, b) => b.amount - a.amount).slice(0, top),
    merchants: byMerchant(spends).slice(0, top),
  };
}

/** Spend per payee (same normalised name), biggest total first; `name` is how the latest payment spelled it. */
function byMerchant<T extends TrendRow & { merchantRaw?: string }>(spends: T[]) {
  const by = new Map<string, { key: string; name: string; total: number; count: number; last: Date }>();
  for (const t of spends) {
    const key = normalizeMerchantKey(t.merchantRaw ?? '');
    if (!key) continue;
    const m = by.get(key) ?? { key, name: '', total: 0, count: 0, last: new Date(0) };
    if (t.occurredAt >= m.last) { m.name = t.merchantRaw!.trim(); m.last = t.occurredAt; }
    by.set(key, { ...m, total: m.total + t.amount, count: m.count + 1 });
  }
  return [...by.values()].sort((a, b) => b.total - a.total || b.count - a.count).map(({ key, name, total, count }) => ({ key, name, total, count }));
}

export interface Recurring { key: string; sample: string; amount: number; months: number; last: Date }
const MIN_REPEATS = 3, AMOUNT_SPREAD = 0.15;

/**
 * Payments that look like rent or a subscription: the same payee exactly once in each month it appears, in at least
 * MIN_REPEATS months, for about the same amount. Payees paid several times a month (food delivery) never qualify.
 */
export function recurringPayments<T extends TrendRow & { merchantRaw: string }>(txns: T[], keys: SystemKeyById): Recurring[] {
  const by = new Map<string, T[]>();
  for (const t of txns) {
    const key = normalizeMerchantKey(t.merchantRaw);
    if (!key || t.amount <= 0 || !isSpend(t, keys)) continue;
    by.set(key, [...(by.get(key) ?? []), t]);
  }
  const out: Recurring[] = [];
  for (const [key, ts] of by) {
    const months = new Set(ts.map(t => monthKey(t.occurredAt)));
    if (months.size < MIN_REPEATS || months.size !== ts.length) continue;
    const amounts = ts.map(t => t.amount).sort((a, b) => a - b);
    const mid = amounts[Math.floor(amounts.length / 2)];
    if (amounts.some(a => Math.abs(a - mid) > mid * AMOUNT_SPREAD)) continue;
    const last = ts.reduce((a, b) => (b.occurredAt > a.occurredAt ? b : a));
    out.push({ key, sample: last.merchantRaw.trim(), amount: mid, months: months.size, last: last.occurredAt });
  }
  return out.sort((a, b) => b.amount - a.amount);
}

/** `tight`: the current budget is under TOO_TIGHT of a usual month, so it is likely to be ignored; `suggested` is then a reachable step. */
export interface BudgetSuggestion { categoryId: string; usual: number; suggested: number; current: number | null; tight: boolean }
const MIN_FULL_MONTHS = 2, ROUND_TO = 10000; // ₹100, in paise
const MAX_CUT = 0.15; // the most a target asks below a usual month, so it stays reachable
const TOO_TIGHT = 0.5;

/**
 * A budget that trims spending: the category's leanest full month (you've managed it before), but never more than
 * MAX_CUT below its usual (median) month, rounded down to ₹100. Steady costs such as bills get only a small cut, and
 * one that saves under ₹100 is not offered. Offered where there is no budget yet or the budget is looser. A budget under
 * half a usual month is flagged as `tight` instead, with the target as a step the user may choose; it is never raised for them.
 */
export function suggestBudgets(txns: TrendRow[], categoryIds: string[], months: string[], now: Date, keys: SystemKeyById,
  budgetOf: (categoryId: string) => number | null): BudgetSuggestion[] {
  const first = txns.reduce<string | null>((f, t) => { const m = monthKey(t.occurredAt); return f && f <= m ? f : m; }, null);
  const full = months.filter(m => first && m >= first && m < monthKey(now)); // months before tracking began aren't ₹0 months
  if (full.length < MIN_FULL_MONTHS) return [];
  const out: BudgetSuggestion[] = [];
  for (const id of categoryIds) {
    const vals = categorySeries(txns, id, full, keys).sort((a, b) => a - b);
    const n = vals.length;
    const usual = n % 2 ? vals[(n - 1) / 2] : (vals[n / 2 - 1] + vals[n / 2]) / 2;
    const suggested = Math.floor(Math.max(vals[0], usual * (1 - MAX_CUT)) / ROUND_TO) * ROUND_TO;
    if (suggested <= 0) continue;
    const current = budgetOf(id);
    if (current !== null && current > 0 && current < usual * TOO_TIGHT) { out.push({ categoryId: id, usual, suggested, current, tight: true }); continue; }
    if (usual - suggested < ROUND_TO) continue; // a fixed cost (same every month) has nothing to trim
    if (current !== null && current > 0 && current <= suggested) continue; // already as tight or tighter
    out.push({ categoryId: id, usual, suggested, current, tight: false });
  }
  // Warnings first, then the biggest saving.
  return out.sort((a, b) => Number(b.tight) - Number(a.tight) || (b.usual - b.suggested) - (a.usual - a.suggested));
}
