import { formatINR, formatINRCompact } from '../currency';

test('formats paise to INR with rupee symbol', () => {
  expect(formatINR(45000)).toBe('₹450.00');
  expect(formatINR(1250000)).toBe('₹12,500.00');
  expect(formatINR(-45000)).toBe('-₹450.00');
});

test('compact format for charts', () => {
  expect(formatINRCompact(125000)).toBe('₹1.3k');
  expect(formatINRCompact(2000000)).toBe('₹20k');
});
