import { makeTestDb } from '@/test/db';
import { createOwnAccount } from '@/accounts/OwnAccountService';
import type Category from '@/db/models/Category';
import type OwnAccount from '@/db/models/OwnAccount';
import type Receivable from '@/db/models/Receivable';
import type Transaction from '@/db/models/Transaction';
import { transactionsCsv } from '@/backup/csv';
import { matchesSearch } from '@/format/historyFilter';
import { monthKey } from '@/lib/month';
import { addReceivable, outstanding } from '@/receivables/ReceivableService';
import { applyRepayment, declineRepayment, matchPerson, undoRepayment } from '@/receivables/RepaymentService';
import { categorySpend, monthlySpend } from '@/totals/totals';
import { inSpendMonth } from '@/budgets/BudgetService';
import { monthDetail } from '@/trends/TrendsService';
import { markAsTransfer, runPairMatching, unmarkTransfer } from '@/transfers/TransferService';
import { deleteTransaction, editTransaction, markRefund, refundablePayments } from '../TransactionService';

async function setup() {
  const db = await makeTestDb();
  const cats = await db.get<Category>('categories').query().fetch();
  const cat = (k: string) => cats.find(c => c.systemKey === k || c.name === k)!.id;
  const keys = Object.fromEntries(cats.map(c => [c.id, c.systemKey]));
  const a = await createOwnAccount({ label: 'A', type: 'bank', openingBalance: 10000 }, db);
  const b = await createOwnAccount({ label: 'B', type: 'bank', openingBalance: 10000 }, db);
  const mk = (o: Partial<Transaction>) => db.write(() => db.get<Transaction>('transactions').create(t => {
    Object.assign(t, { rawCaptureText: 'x', captureChannel: 'sms', sourcePackage: 'p', amount: 1000, direction: 'debit', merchantRaw: 'M',
      categoryId: cat('Food'), status: 'categorized', occurredAt: new Date(), accountRef: a.id, accountRefType: 'own_account', ...o });
  }));
  const balance = async (id: string) => (await db.get<OwnAccount>('own_accounts').find(id)).currentBalance;
  const spent = async () => monthlySpend(await db.get<Transaction>('transactions').query().fetch(), monthKey(new Date()), keys);
  return { db, cat, keys, a, b, mk, balance, spent };
}

test('edit moves the money between accounts and rejects bad input', async () => {
  const { db, a, b, mk, balance } = await setup();
  const t = await mk({});
  const when = new Date(Date.now() - 1000);
  await editTransaction(t.id, { amount: 2500, merchantRaw: ' Chai ', occurredAt: when, accountRef: b.id }, db);
  expect([t.amount, t.merchantRaw, t.occurredAt.getTime(), t.accountRef]).toEqual([2500, 'Chai', when.getTime(), b.id]);
  expect([await balance(a.id), await balance(b.id)]).toEqual([10000, 7500]);
  const ok = { amount: 1, merchantRaw: 'x', occurredAt: when, accountRef: null };
  await expect(editTransaction(t.id, { ...ok, amount: NaN }, db)).rejects.toThrow('greater than zero');
  await expect(editTransaction(t.id, { ...ok, occurredAt: new Date(Date.now() + 1e6) }, db)).rejects.toThrow('future');
  const split = await mk({ billSplitId: 'b1' });
  await expect(editTransaction(split.id, ok, db)).rejects.toThrow('bill split');
});

test('a refund lowers spending in its category and is not income; a debit cannot be one', async () => {
  const { db, cat, keys, mk, spent } = await setup();
  const buy = await mk({ amount: 5000 });
  const back = await mk({ amount: 2000, direction: 'credit', categoryId: cat('money_received') });
  await markRefund(back.id, buy, db);
  expect(await spent()).toBe(3000);
  expect(categorySpend([buy, back], cat('Food'), monthKey(new Date()), keys)).toBe(3000);
  await expect(markRefund(buy.id, buy, db)).rejects.toThrow();
});

test('money back in a later month lowers the month of the payment, and follows it when its date is corrected', async () => {
  const { db, cat, keys, mk } = await setup();
  const buy = await mk({ amount: 300000, occurredAt: new Date(2026, 9, 31, 21) });
  const back = await mk({ amount: 50000, direction: 'credit', categoryId: cat('money_received'), occurredAt: new Date(2026, 10, 1, 18) });
  const small = await mk({ amount: 20000, occurredAt: new Date(2026, 10, 1, 9) });
  expect((await refundablePayments(back, db)).map(t => t.id)).toEqual([buy.id]); // the small one is less than what came back
  const spend = async (m: string) => monthlySpend(await db.get<Transaction>('transactions').query(inSpendMonth(m)).fetch(), m, keys);
  await markRefund(back.id, buy, db);
  expect([await spend('2026-10'), await spend('2026-11')]).toEqual([250000, 20000]);
  expect(monthDetail([buy, back, small], '2026-11', ['2026-10', '2026-11'], new Date(2026, 10, 1, 20), keys)).toMatchObject({ total: 20000, prevTotal: 250000, prevToDate: 0, income: 0 });
  await editTransaction(buy.id, { amount: 300000, merchantRaw: 'M', occurredAt: new Date(2026, 8, 30), accountRef: null }, db);
  expect([await spend('2026-09'), await spend('2026-10'), await spend('2026-11')]).toEqual([250000, 0, 20000]);
  await markRefund(back.id, { categoryId: cat('Food') }, db); // payment not in Kosh: counted when it arrived
  expect(await spend('2026-11')).toBe(-30000);
});

test('"not a transfer" stays undone when pair matching runs again; marking it again re-allows it', async () => {
  const { db, cat, a, b, mk } = await setup();
  const at = new Date();
  const debit = await mk({ status: 'needs_review', categoryId: cat('uncategorized'), occurredAt: at });
  const credit = await mk({ status: 'needs_review', categoryId: cat('uncategorized'), direction: 'credit', accountRef: b.id, occurredAt: at });
  await runPairMatching(db);
  expect(debit.linkedTransactionId).toBe(credit.id);
  await unmarkTransfer(debit.id, db);
  await runPairMatching(db);
  expect([debit.linkedTransactionId, credit.linkedTransactionId]).toEqual([null, null]);
  await markAsTransfer(debit.id, db);
  expect(debit.categoryId).toBe(cat('internal_transfer'));
  expect(a.id).not.toBe(b.id);
});

test('a repayment pays the oldest entries first, leaves income, and undoing or deleting it restores the debt', async () => {
  const { db, cat, mk } = await setup();
  const owe = (amount: number, over: object = {}) => db.write(() => db.get<Receivable>('receivables').create(r => {
    Object.assign(r, { personName: 'Ravi Kumar', contactId: null, amount, amountRepaid: 0, note: null, source: 'bill_split', billSplitId: null, settledAt: null, ...over });
  }));
  const r1 = await owe(3000), r2 = await owe(4000), mine = await owe(9000, { iOwe: true });
  const pay = await mk({ amount: 5000, direction: 'credit', merchantRaw: 'RAVI KUMAR', categoryId: cat('money_received') });
  const all = () => db.get<Receivable>('receivables').query().fetch();
  const who = matchPerson(pay, await all(), [])!;
  expect([who.name, who.outstanding]).toEqual(['Ravi Kumar', 7000]); // what I owe him isn't part of it
  expect(await applyRepayment(pay.id, who.personKey, db)).toBe(true);
  expect([outstanding(r1), outstanding(r2), outstanding(mine)]).toEqual([0, 2000, 9000]);
  expect(pay.categoryId).toBe(cat('settlement'));
  expect(await applyRepayment(pay.id, who.personKey, db)).toBe(false); // once only
  await undoRepayment(pay.id, db);
  expect([outstanding(r1), outstanding(r2), pay.categoryId]).toEqual([3000, 4000, cat('money_received')]);
  await applyRepayment(pay.id, who.personKey, db);
  expect(await deleteTransaction(pay.id, db)).toBeNull();
  expect([outstanding(r1), outstanding(r2)]).toEqual([3000, 4000]);
});

test('repayments are only suggested for one clear person', async () => {
  const { db, mk } = await setup();
  await addReceivable({ personName: 'Ravi', amount: 100 }, db);
  const rows = await db.get<Receivable>('receivables').query().fetch();
  expect(matchPerson({ merchantRaw: 'ravi@ybl', counterpartyContactId: null }, rows, [])?.name).toBe('Ravi');
  expect(matchPerson({ merchantRaw: 'ANITA', counterpartyContactId: null }, rows, [])).toBeNull();
  expect(matchPerson({ merchantRaw: '', counterpartyContactId: null }, rows, [])).toBeNull();
  const t = await mk({ direction: 'credit' });
  await declineRepayment(t.id, db);
  expect(t.repayment).toBe('');
});

test('search matches payee, note, category and amount; every word must match', () => {
  const t = { merchantRaw: 'zomato@hdfcbank', direction: 'debit' as const, note: 'team lunch', amount: 125050, upiRefNo: '100000000001' };
  for (const q of ['', 'zomato', 'LUNCH', 'food', '1250', '1,250.50', '₹1250.5', 'zomato 1250', '100000000001']) expect([q, matchesSearch(t, q, 'Food')]).toEqual([q, true]);
  for (const q of ['swiggy', '125', 'zomato 99']) expect([q, matchesSearch(t, q, 'Food')]).toEqual([q, false]);
});

test('CSV: signed rupees, quoting, and names that look like formulas are defused', async () => {
  const { db, mk } = await setup();
  await mk({ merchantRaw: '=HYPERLINK("x"), Cafe', amount: 12345, occurredAt: new Date(2026, 6, 3, 9, 5), note: 'a "b"' });
  const [head, line] = (await transactionsCsv(db)).split('\r\n');
  expect(head).toBe('Date,Time,Payee,Amount,Category,Account,Note,UPI ref');
  expect(line).toBe(`2026-07-03,09:05,"'=HYPERLINK(""x""), Cafe",-123.45,Food,A,"a ""b""",`);
});
