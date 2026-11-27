import { donutSlices } from '../donut';
import type { TotalsRow } from '../totals';

const row = (o: Partial<TotalsRow>): TotalsRow =>
  ({ categoryId: 'a', direction: 'debit', amount: 100, status: 'categorized', billSplitId: null, occurredAt: new Date(2026, 7, 5), ...o });
const names = { a: 'A', b: 'B', c: 'C', d: 'D', e: 'E', f: 'F', g: 'G', t: 'T' };
const keys = { t: 'internal_transfer' } as const;

test('excludes review/transfer/other-month rows; orders by amount', () => {
  const s = donutSlices([row({ categoryId: 'a' }), row({ categoryId: 'b', amount: 300 }), row({ categoryId: 'c', status: 'needs_review' }),
    row({ categoryId: 't' }), row({ categoryId: 'a', occurredAt: new Date(2026, 6, 1) })], '2026-08', keys, names);
  expect(s.map(x => x.key)).toEqual(['b', 'a']);
  expect(s[0].pct).toBeCloseTo(0.75);
  expect(s.map(x => x.colorIndex)).toEqual([0, 1]);
});

test('groups beyond top 5 as Other', () => {
  const rows = ['a', 'b', 'c', 'd', 'e', 'f', 'g'].map((id, i) => row({ categoryId: id, amount: 700 - i * 100 }));
  const s = donutSlices(rows, '2026-08', keys, names);
  expect(s).toHaveLength(6);
  expect(s[5]).toMatchObject({ key: 'other', label: 'Other', amount: 300 }); // 200 + 100
  expect(s[5].colorIndex).toBe(5);
  expect(s.reduce((x, y) => x + y.pct, 0)).toBeCloseTo(1);
});

test('empty when no categorized spend', () => {
  expect(donutSlices([], '2026-08', keys, names)).toEqual([]);
});

