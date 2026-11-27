import { isDuplicate } from '../dedup';

const base = { amount: 45000, direction: 'debit' as const, merchant_raw: 'ZOMATO/NEWDELHI/IN', upi_ref_no: null };

test('exact UPI ref match dedups', () => {
  expect(isDuplicate({ ...base, upi_ref_no: '100000000002', occurred_at: 1000 },
                     { amount: 45000, direction: 'debit', merchantRaw: 'something else', upiRefNo: '100000000002', timestamp: 1000 + 60_000 }))
    .toBe(true);
});

test('one-side-missing-ref falls back to merchant similarity', () => {
  expect(isDuplicate({ ...base, upi_ref_no: null, occurred_at: 1000 },
                     { amount: 45000, direction: 'debit', merchantRaw: 'ZOMATO NEWDELHI IN', upiRefNo: undefined, timestamp: 1000 + 60_000 }))
    .toBe(true);
});

test('same ref but different amount is NOT a duplicate', () => {
  expect(isDuplicate({ ...base, upi_ref_no: '123', occurred_at: 1000 },
                     { amount: 99999, direction: 'debit', merchantRaw: 'x', upiRefNo: '123', timestamp: 1000 }))
    .toBe(false);
});

test('similar merchant but outside window is NOT a duplicate', () => {
  expect(isDuplicate({ ...base, upi_ref_no: null, occurred_at: 0 },
                     { amount: 45000, direction: 'debit', merchantRaw: 'ZOMATO NEW DELHI', upiRefNo: undefined, timestamp: 0 + 10 * 60 * 1000 }))
    .toBe(false);
});

test('conflicting refs are NOT a duplicate', () => {
  expect(isDuplicate({ ...base, upi_ref_no: '111', occurred_at: 1000 },
                     { amount: 45000, direction: 'debit', merchantRaw: 'ZOMATO NEW DELHI', upiRefNo: '222', timestamp: 1000 }))
    .toBe(false);
});

test('direction mismatch is NOT a duplicate', () => {
  expect(isDuplicate({ ...base, occurred_at: 1000 },
                     { amount: 45000, direction: 'credit', merchantRaw: 'ZOMATO/NEWDELHI/IN', upiRefNo: undefined, timestamp: 1000 + 60_000 }))
    .toBe(false);
});

test('both-empty merchants with no refs are NOT a duplicate (BOB credits)', () => {
  expect(isDuplicate({ amount: 600000, direction: 'credit', merchant_raw: '', upi_ref_no: null, occurred_at: 1000 },
                     { amount: 600000, direction: 'credit', merchantRaw: '', upiRefNo: undefined, timestamp: 1000 + 60_000 }))
    .toBe(false);
});
