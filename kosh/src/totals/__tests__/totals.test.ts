import { isSpend, monthlySpend, categorySpend, type TotalsRow } from '../totals';

const keys = { t: 'internal_transfer', s: 'settlement', m: 'money_sent', u: 'uncategorized' } as const;
const row = (o: Partial<TotalsRow>): TotalsRow =>
  ({ categoryId: 'food', direction: 'debit', amount: 100, status: 'categorized', billSplitId: null, occurredAt: new Date(2026, 7, 5), ...o });

test('isSpend rules', () => {
  expect(isSpend(row({}), keys)).toBe(true);
  expect(isSpend(row({ direction: 'credit' }), keys)).toBe(false);
  expect(isSpend(row({ categoryId: 't' }), keys)).toBe(false);
  expect(isSpend(row({ categoryId: 's' }), keys)).toBe(false);
  expect(isSpend(row({ categoryId: 'm' }), keys)).toBe(true);
  expect(isSpend(row({ billSplitId: 'bs1' }), keys)).toBe(false);
  expect(isSpend(row({ categoryId: 'u', status: 'needs_review' }), keys)).toBe(true);
});

test('needs_review counts toward monthly but not category spend; month filtered', () => {
  const rows = [row({}), row({ status: 'needs_review', amount: 50 }), row({ occurredAt: new Date(2026, 6, 1) }), row({ categoryId: 't' })];
  expect(monthlySpend(rows, '2026-08', keys)).toBe(150);
  expect(categorySpend(rows, 'food', '2026-08', keys)).toBe(100);
});
