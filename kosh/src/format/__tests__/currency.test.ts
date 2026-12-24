import { formatINR, formatINRCompact, guessFromMessage } from '../currency';

test('formats paise to INR with rupee symbol', () => {
  expect(formatINR(45000)).toBe('₹450.00');
  expect(formatINR(1250000)).toBe('₹12,500.00');
  expect(formatINR(-45000)).toBe('-₹450.00');
});

test('compact format for charts', () => {
  expect(formatINRCompact(125000)).toBe('₹1.3k');
  expect(formatINRCompact(2000000)).toBe('₹20k');
});

test('fill-in form starts from the amount and direction in the message', () => {
  expect(guessFromMessage('Rs.1,640.50 debited from A/c on 24-12-26 to BOOKWORM. Avl bal Rs 900')).toEqual({ amount: '1,640.50', direction: 'debit' });
  expect(guessFromMessage('INR 500 credited to A/c by RAVI')).toEqual({ amount: '500', direction: 'credit' });
  expect(guessFromMessage('Your request is registered')).toEqual({ amount: '', direction: 'debit' });
});
