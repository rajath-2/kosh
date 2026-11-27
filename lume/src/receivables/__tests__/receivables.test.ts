import { makeTestDb } from '@/test/db';
import {
  addReceivable, recordRepayment, markSettled, reopen, deleteReceivable, outstanding, writtenOff, summarizeByPerson, totalOutstanding,
} from '../ReceivableService';
import { monthlySpend } from '@/totals/totals';

const row = (personName: string, amount: number, amountRepaid = 0, contactId: string | null = null, settledAt: Date | null = null) => ({ personName, amount, amountRepaid, contactId, settledAt });

test('summarizeByPerson groups by contact id else lowercased name, drops settled, sorts desc', () => {
  const s = summarizeByPerson([row('Asha', 1000, 400), row('asha ', 500), row('Bob', 9000), row('Cy', 100, 100, null, new Date()), row('Dee', 700, 100, null, new Date()), row('Ram', 200, 0, 'c1'), row('Ramesh', 300, 0, 'c1')]);
  expect(s.map(x => [x.name, x.outstanding, x.openCount])).toEqual([['Bob', 9000, 1], ['Asha', 1100, 2], ['Ram', 500, 2]]);
  expect(totalOutstanding([row('a', 100, 40), row('b', 50)])).toBe(110);
  expect(outstanding(row('a', 100, 40))).toBe(60);
});

test('add validates; partial then full repayment sets settled_at; over/zero repayment rejected', async () => {
  const db = await makeTestDb();
  await expect(addReceivable({ personName: '  ', amount: 100 }, db)).rejects.toThrow();
  await expect(addReceivable({ personName: 'A', amount: 0 }, db)).rejects.toThrow();
  const r = await addReceivable({ personName: ' Asha ', amount: 1000, note: ' lunch ' }, db);
  expect(r).toMatchObject({ personName: 'Asha', note: 'lunch', source: 'manual', amountRepaid: 0, settledAt: null });
  await recordRepayment(r.id, 400, db);
  expect(r.settledAt).toBeNull();
  await expect(recordRepayment(r.id, 601, db)).rejects.toThrow('exceeds');
  await expect(recordRepayment(r.id, 0, db)).rejects.toThrow();
  expect(r.amountRepaid).toBe(400);
  await recordRepayment(r.id, 600, db);
  expect(r.settledAt).toBeInstanceOf(Date);
  await deleteReceivable(r.id, db);
  expect(await db.get('receivables').query().fetchCount()).toBe(0);
});

test('receivables never create transactions or change spend', async () => {
  const db = await makeTestDb();
  await addReceivable({ personName: 'A', amount: 1000 }, db);
  expect(await db.get('transactions').query().fetchCount()).toBe(0);
  expect(monthlySpend([], '2026-08', {})).toBe(0);
});

test('markSettled keeps repaid (remainder written off); reopen restores exactly the remainder; reopen on open is a no-op', async () => {
  const db = await makeTestDb();
  const r = await addReceivable({ personName: 'A', amount: 1000 }, db);
  await recordRepayment(r.id, 400, db);
  await reopen(r.id, db);
  expect(r).toMatchObject({ amountRepaid: 400, settledAt: null });
  await markSettled(r.id, db);
  expect(r.amountRepaid).toBe(400);
  expect(outstanding(r)).toBe(0);
  expect(writtenOff(r)).toBe(600);
  await reopen(r.id, db);
  expect(r.amountRepaid).toBe(400);
  expect(outstanding(r)).toBe(600);
});

test('"Paid back" settles in one step; reopening a fully paid entry owes the full amount again', async () => {
  const db = await makeTestDb();
  const r = await addReceivable({ personName: 'A', amount: 1000 }, db);
  await recordRepayment(r.id, 300, db);
  await recordRepayment(r.id, outstanding(r), db); // the "Paid back" button
  expect(r.settledAt).toBeInstanceOf(Date);
  expect(r.amountRepaid).toBe(1000);
  expect(writtenOff(r)).toBe(0);
  expect(totalOutstanding([r])).toBe(0);
  await reopen(r.id, db);
  expect(r).toMatchObject({ settledAt: null, amountRepaid: 0 });
  expect(outstanding(r)).toBe(1000);
});
