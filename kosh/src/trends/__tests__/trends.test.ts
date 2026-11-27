import { monthlyTotals, categorySeries, trendMonths, type TrendRow } from '../TrendsService';
import { barRects, linePoints, smoothPath } from '../chartGeometry';
import { monthKey, shiftMonth } from '@/lib/month';

const keys = { cat: undefined, it: 'internal_transfer', ms: 'money_sent', st: 'settlement' } as const;
const row = (o: Partial<TrendRow>): TrendRow => ({ categoryId: 'cat', direction: 'debit', amount: 0, status: 'categorized', billSplitId: null, occurredAt: new Date(2026, 7, 5), ...o });
const now = new Date(2026, 7, 20);

test('groups debits by month, excluding transfers, settlements, credits and bill captures', () => {
  const t = monthlyTotals([
    row({ amount: 100000 }),
    row({ amount: 50000, categoryId: 'it' }),
    row({ amount: 70000, categoryId: 'st' }),
    row({ amount: 200000, categoryId: 'ms' }),
    row({ amount: 900000, direction: 'credit' }),
    row({ amount: 760000, billSplitId: 'bs1' }),
    row({ amount: 30000, status: 'needs_review' }), // counts toward total (matches Home)
    row({ amount: 5, occurredAt: new Date(2026, 0, 1) }), // outside 6-month window
  ], 6, now, keys);
  expect(t['2026-08']).toEqual({ total: 330000, moneySent: 200000 });
  expect(Object.keys(t)).toEqual(['2026-03', '2026-04', '2026-05', '2026-06', '2026-07', '2026-08']);
});

test('totals keys always match the months list for the same anchor', () => {
  for (const d of [new Date(2026, 0, 31), new Date(2026, 7, 1), new Date(2026, 11, 15)]) {
    expect(Object.keys(monthlyTotals([], 6, d, keys))).toEqual(trendMonths(d, 6));
  }
});

test('category series counts categorized rows only', () => {
  const s = categorySeries([row({ amount: 10 }), row({ amount: 99, status: 'needs_review' }), row({ amount: 7, occurredAt: new Date(2026, 6, 1) })], 'cat', trendMonths(now, 3), keys);
  expect(s).toEqual([0, 7, 10]);
});

test('month helpers', () => {
  expect(monthKey(new Date(2026, 7, 1))).toBe('2026-08');
  expect(shiftMonth('2026-01', -1)).toBe('2025-12');
});

test('geometry', () => {
  const b = barRects([50, 100], 112, 100, 12);
  expect(b[1]).toEqual({ x: 62, y: 0, w: 50, h: 100 });
  expect(b[0].h).toBe(50);
  expect(barRects([0, 0], 10, 10).every(r => r.h === 0)).toBe(true);
  const [p] = linePoints([[0, 10]], 100, 50);
  expect(p).toEqual([{ x: 0, y: 50 }, { x: 100, y: 0 }]);
  expect(smoothPath(p)).toBe('M0,50 C50,50 50,0 100,0');
  expect(smoothPath([])).toBe('');
});
