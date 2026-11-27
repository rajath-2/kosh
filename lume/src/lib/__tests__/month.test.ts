import { shiftMonth } from '../month';

test('shiftMonth rolls over year boundaries', () => {
  expect(shiftMonth('2026-12', 1)).toBe('2027-01');
  expect(shiftMonth('2026-01', -1)).toBe('2025-12');
  expect(shiftMonth('2026-03', -15)).toBe('2024-12');
});
