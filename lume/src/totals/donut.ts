import { categorySpend, type SystemKeyById, type TotalsRow } from './totals';

export interface DonutSlice { key: string; label: string; amount: number; pct: number; colorIndex: number }
export const OTHER_COLOR_INDEX = 5; // chart1..chart5 by rank, chartOther last

/** Per-category categorized spend (totals rules), top `max` by amount, the rest grouped as "Other". */
export function donutSlices(
  rows: TotalsRow[], month: string, keys: SystemKeyById, names: Record<string, string>, max = 5,
): DonutSlice[] {
  const per = [...new Set(rows.map(r => r.categoryId))]
    .map(id => ({ key: id, label: names[id] ?? 'Unknown', amount: categorySpend(rows, id, month, keys) }))
    .filter(s => s.amount > 0)
    .sort((a, b) => b.amount - a.amount || a.key.localeCompare(b.key));
  const total = per.reduce((s, x) => s + x.amount, 0);
  const top = per.slice(0, max);
  const rest = per.slice(max).reduce((s, x) => s + x.amount, 0);
  const slices = top.map((s, i) => ({ ...s, colorIndex: i }));
  if (rest > 0) slices.push({ key: 'other', label: 'Other', amount: rest, colorIndex: OTHER_COLOR_INDEX });
  return slices.map(s => ({ ...s, pct: s.amount / total }));
}

