/** YYYY-MM key in local time — the single month helper (budgets, Home, Trends). */
export const monthKey = (d: Date): string => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;

/** Local-time [start, end] epoch ms of a YYYY-MM month (end = last ms of the month). */
export function monthRange(key: string): { start: number; end: number } {
  const [y, m] = key.split('-').map(Number);
  return { start: new Date(y, m - 1, 1).getTime(), end: new Date(y, m, 1).getTime() - 1 };
}

export function shiftMonth(key: string, delta: number): string {
  const [y, m] = key.split('-').map(Number);
  return monthKey(new Date(y, m - 1 + delta, 1));
}

/** "November 2026" for a YYYY-MM key ("Nov 2026" when short). */
export function monthLongLabel(key: string, month: 'long' | 'short' = 'long'): string {
  const [y, m] = key.split('-').map(Number);
  return new Date(y, m - 1).toLocaleDateString('en-IN', { month, year: 'numeric' });
}
