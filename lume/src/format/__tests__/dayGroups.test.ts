import { groupByDay, dayLabel } from '../dayGroups';

const now = new Date(2026, 7, 3, 15);

test('labels relative and absolute days', () => {
  expect(dayLabel(new Date(2026, 7, 3, 1), now)).toBe('Today');
  expect(dayLabel(new Date(2026, 7, 2, 23), now)).toBe('Yesterday');
  expect(dayLabel(new Date(2026, 7, 1), now)).toBe('Aug 1');
  expect(dayLabel(new Date(2025, 11, 31), now)).toBe('Dec 31, 2025');
});

test('groups consecutive items by day', () => {
  const items = [new Date(2026, 7, 3, 12), new Date(2026, 7, 3, 9), new Date(2026, 7, 1, 8)];
  const s = groupByDay(items, d => d, now);
  expect(s.map(x => [x.title, x.data.length])).toEqual([['Today', 2], ['Aug 1', 1]]);
});
