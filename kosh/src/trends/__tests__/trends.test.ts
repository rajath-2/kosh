import { categorySeries, trendMonths, monthDetail, activeMonths, recurringPayments, suggestBudgets, type TrendRow } from '../TrendsService';
import { barRects, linePoints, smoothPath } from '../chartGeometry';
import { monthKey, shiftMonth } from '@/lib/month';

const keys = { cat: undefined, it: 'internal_transfer', ms: 'money_sent', st: 'settlement' } as const;
const row = (o: Partial<TrendRow>): TrendRow => ({ categoryId: 'cat', direction: 'debit', amount: 0, status: 'categorized', billSplitId: null, occurredAt: new Date(2026, 7, 5), ...o });
const now = new Date(2026, 7, 20);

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

test('month detail: totals, comparisons, per-day, categories and biggest spends', () => {
  const months = trendMonths(now, 3); // 2026-06..08, now = 20 Aug
  const d = monthDetail([
    row({ amount: 3000 }),
    row({ amount: 1000, categoryId: 'ms' }),
    row({ amount: 500, status: 'needs_review' }),
    row({ amount: 9999, categoryId: 'it' }),             // transfer: not spend
    row({ amount: 2000, occurredAt: new Date(2026, 6, 3) }), // July
    row({ amount: 600, occurredAt: new Date(2026, 6, 25) }),  // July, after the 20th: in July's total, not in "by this date"
    row({ amount: 4000, occurredAt: new Date(2026, 5, 3) }), // June
  ], '2026-08', months, now, keys, 2);
  expect(d.total).toBe(4500);
  expect(d.prevTotal).toBe(2600);
  expect(d.prevToDate).toBe(2000);
  expect(d.avg).toBe(3300); // June and July only: the current month is partial
  expect(d.perDay).toBe(4500 / 20);
  expect(d.count).toBe(3);
  expect(d.uncategorized).toBe(500);
  expect(d.cats).toEqual([{ id: 'cat', amount: 3000, pct: 3000 / 4500, delta: 1000 }, { id: 'ms', amount: 1000, pct: 1000 / 4500, delta: 1000 }]);
  expect(d.biggest.map(t => t.amount)).toEqual([3000, 1000]);
  // Day 20 of 31: this month's pace (4500/20) weighted 20/31, June–July's daily rate (6600 over 61 days) the rest.
  expect(d.forecast).toBeCloseTo(4500 + ((20 / 31) * (4500 / 20) + (11 / 31) * (6600 / 61)) * 11);
  expect(monthDetail([], '2026-07', months, now, keys)).toMatchObject({ total: 0, avg: null, perDay: 0, cats: [], forecast: null, prevToDate: null }); // a past month: no forecast, no same-day comparison
});

test('month detail: income leaves out own-account transfers and settlements; no forecast in the first days', () => {
  const d = monthDetail([
    row({ direction: 'credit', amount: 50000, categoryId: 'mr' }),
    row({ direction: 'credit', amount: 9000, categoryId: 'it' }),
    row({ direction: 'credit', amount: 700, categoryId: 'st' }),
  ], '2026-08', trendMonths(now, 3), new Date(2026, 7, 3), { ...keys, mr: 'money_received' });
  expect(d.income).toBe(50000);
  expect(d.forecast).toBeNull();
});

test('active months drop the empty months before the first transaction, keeping at least three', () => {
  const months = trendMonths(now); // 2026-03..08
  expect(activeMonths(months, [row({ occurredAt: new Date(2026, 3, 9) })])).toEqual(['2026-04', '2026-05', '2026-06', '2026-07', '2026-08']);
  expect(activeMonths(months, [row({})])).toEqual(['2026-06', '2026-07', '2026-08']);
  expect(activeMonths(months, [])).toEqual(['2026-06', '2026-07', '2026-08']);
});

test('recurring: one similar charge a month for three months; several a month or varying amounts do not count', () => {
  const at = (m: number, d = 5) => new Date(2026, m, d);
  const r = (merchantRaw: string, amount: number, occurredAt: Date) => ({ ...row({ amount, occurredAt }), merchantRaw });
  const out = recurringPayments([
    r('Netflix ', 64900, at(4)), r('netflix', 64900, at(5)), r('NETFLIX', 64900, at(6, 9)),
    r('Swiggy', 30000, at(4)), r('Swiggy', 31000, at(4, 9)), r('Swiggy', 30000, at(5)), r('Swiggy', 30000, at(6)),
    r('Landlord', 1500000, at(4)), r('Landlord', 500000, at(5)), r('Landlord', 1500000, at(6)),
    r('Gym', 100000, at(5)), r('Gym', 100000, at(6)),
    r('', 9900, at(4)), r('', 9900, at(5)), r('', 9900, at(6)),
  ], keys);
  expect(out).toEqual([{ key: 'netflix', sample: 'NETFLIX', amount: 64900, months: 3, last: at(6, 9) }]);
});

test('budget suggestions: aim at the leanest full month, at most 15% under the usual, rounded down; never raise a budget', () => {
  const months = trendMonths(now); // 2026-03..08; now is in 08
  const at = (m: number, amount: number, categoryId = 'cat') => ({ ...row({ amount, occurredAt: new Date(2026, m, 2) }), categoryId });
  const txns = [
    at(4, 120000), at(5, 180000), at(6, 155050),   // cat, May–Jul (Mar/Apr predate tracking): usual ₹1,550.50, leanest ₹1,200
    at(7, 999999),                                 // current month: partial, ignored
    at(4, 300000, 'bills'), at(5, 320000, 'bills'), at(6, 310000, 'bills'), // steady: leanest ₹3,000 is within 15%
    at(4, 500000, 'rent'), at(5, 500000, 'rent'), at(6, 500000, 'rent'),     // fixed: nothing to trim, not offered
  ];
  const s = suggestBudgets(txns, ['cat', 'bills', 'rent', 'none'], months, now, keys, () => null);
  expect(s).toEqual([
    { categoryId: 'cat', usual: 155050, suggested: 130000, current: null, tight: false },   // 85% of usual = ₹1,317.9 → ₹1,300
    { categoryId: 'bills', usual: 310000, suggested: 300000, current: null, tight: false },
  ]);
  expect(suggestBudgets(txns, ['cat'], months, now, keys, () => 100000)).toEqual([]); // tighter but reachable (over half): left alone
  // Under half a usual month: flagged, warnings first, with the reachable target; fixed costs are flagged too.
  expect(suggestBudgets(txns, ['cat', 'rent'], months, now, keys, id => (id === 'cat' ? 70000 : 100000))).toEqual([
    { categoryId: 'cat', usual: 155050, suggested: 130000, current: 70000, tight: true },
    { categoryId: 'rent', usual: 500000, suggested: 500000, current: 100000, tight: true },
  ]);
  expect(suggestBudgets(txns, ['cat'], months, now, keys, () => 500000)).toEqual([{ categoryId: 'cat', usual: 155050, suggested: 130000, current: 500000, tight: false }]);
  expect(suggestBudgets([at(6, 5000)], ['cat'], months, now, keys, () => null)).toEqual([]); // one full month only
});

test('month detail: top places add up each payee across spellings, biggest total first, unnamed left out', () => {
  const r = (merchantRaw: string, amount: number, day: number, o: Partial<TrendRow> = {}) => ({ ...row({ amount, occurredAt: new Date(2026, 7, day), ...o }), merchantRaw });
  const d = monthDetail([
    r('Swiggy', 30000, 2), r('SWIGGY ', 40000, 9), r('Zepto', 60000, 4), r('', 90000, 5),
    r('Swiggy', 50000, 10, { categoryId: 'it' }),                           // transfer: not spend
    r('Swiggy', 50000, 3, { occurredAt: new Date(2026, 6, 3) }),             // last month
  ], '2026-08', trendMonths(now, 3), now, keys);
  expect(d.merchants).toEqual([
    { key: 'swiggy', name: 'SWIGGY', total: 70000, count: 2 },
    { key: 'zepto', name: 'Zepto', total: 60000, count: 1 },
  ]);
});

test('forecast: repeat payments still due are added once, not multiplied by the pace; starts on day 3 with history', () => {
  const r = (merchantRaw: string, amount: number, m: number, d: number) => ({ ...row({ amount, occurredAt: new Date(2026, m, d) }), merchantRaw });
  const history = [5, 6, 7].flatMap(m => [r('Greenview Rentals', 1500000, m, 3), r('Swiggy', 30000, m, 10), r('Swiggy', 31000, m, 20)]); // Jun–Aug
  const months = trendMonths(new Date(2026, 8, 1), 4); // 2026-06..09
  const early = monthDetail([...history, r('Swiggy', 9000, 8, 1)], '2026-09', months, new Date(2026, 8, 3), keys);
  // Sep 3 of 30: rent not paid yet → ₹15,000 due once; other spend: this month 9000/3, history 3×61000 over 92 days.
  const rate = (3 / 30) * (9000 / 3) + (27 / 30) * ((3 * 61000) / 92);
  expect(early.forecast).toBeCloseTo(9000 + 1500000 + rate * 27);
  expect(early.due).toEqual({ total: 1500000, items: [{ key: 'greenview_rentals', name: 'Greenview Rentals', amount: 1500000 }] });
  // Once the rent is paid it is spent, not due, and it never feeds the daily pace.
  const paid = monthDetail([...history, r('Swiggy', 9000, 8, 1), r('Greenview Rentals', 1500000, 8, 3)], '2026-09', months, new Date(2026, 8, 4), keys);
  expect(paid.due).toEqual({ total: 0, items: [] });
  expect(paid.forecast).toBeCloseTo(1509000 + ((4 / 30) * (9000 / 4) + (26 / 30) * ((3 * 61000) / 92)) * 26);
  expect(monthDetail(history, '2026-09', months, new Date(2026, 8, 1), keys).forecast).toBeNull(); // day 1: too early, even with history
});

test('forecast works on model-like rows whose fields are prototype getters (as WatermelonDB records are)', () => {
  class Rec {
    constructor(private raw: TrendRow & { merchantRaw: string }) {}
    get categoryId() { return this.raw.categoryId; } get direction() { return this.raw.direction; } get amount() { return this.raw.amount; }
    get status() { return this.raw.status; } get billSplitId() { return this.raw.billSplitId; } get occurredAt() { return this.raw.occurredAt; }
    get merchantRaw() { return this.raw.merchantRaw; }
  }
  const rent = [5, 6, 7].map(m => new Rec({ ...row({ amount: 1500000, occurredAt: new Date(2026, m, 3) }), merchantRaw: 'Greenview Rentals' }));
  const d = monthDetail(rent, '2026-09', trendMonths(new Date(2026, 8, 1), 4), new Date(2026, 8, 3), keys);
  expect(d.due).toEqual({ total: 1500000, items: [{ key: 'greenview_rentals', name: 'Greenview Rentals', amount: 1500000 }] });
});
