import { Q } from '@nozbe/watermelondb';
import notifee from 'react-native-notify-kit';
import { CaptureService } from '@/capture/CaptureService';
import { makeTestDb } from '@/test/db';
import { monthlySpend } from '@/totals/totals';
import { monthKey } from '@/lib/month';
import type Transaction from '@/db/models/Transaction';
import type Category from '@/db/models/Category';
import type OwnAccount from '@/db/models/OwnAccount';
import type BillSplit from '@/db/models/BillSplit';
import type BillSplitParticipant from '@/db/models/BillSplitParticipant';
import { apportion, computeSettlement, createSplit, findBillDebitCandidates, loadBillDebitCandidates, saveBill, loadBillItems, ME, splitOf, undoSplit } from '../BillSplitService';
import { addReceivable, outstanding } from '@/receivables/ReceivableService';
import { applyRepayment } from '@/receivables/RepaymentService';

test('even split of an odd amount sums exactly', () => {
  expect(apportion(10001, [1, 1, 1])).toEqual([3334, 3334, 3333]);
  expect(apportion(5, [0, 0])).toEqual([3, 2]); // zero weights fall back to even
});

test('items split evenly, tax/tip proportional, shares sum to bill', () => {
  const s = computeSettlement({
    items: [{ price: 60001, assignees: ['me', 'r'] }, { price: 12000, assignees: ['r'] }],
    total: 76001, participants: ['me', 'r', 'z'],
  });
  expect(s.shares.map(x => x.itemSubtotal)).toEqual([30001, 42000, 0]);
  expect(s.shares[2]!.total).toBe(0); // participant with no items owes nothing
  expect(s.total).toBe(76001);
  expect(s.shares[0]!.taxTipShare + s.shares[1]!.taxTipShare).toBe(4000);
  expect(s.unassigned).toEqual([]);
});

test('unassigned items are reported and excluded', () => {
  const s = computeSettlement({ items: [{ price: 100, assignees: [] }, { price: 50, assignees: ['me'] }], total: 50, participants: ['me'] });
  expect(s.unassigned).toEqual([0]);
  expect(s.total).toBe(50);
});

test('candidates: same amount + account, within window, unreconciled, closest first', () => {
  const at = new Date(2026, 7, 3, 12, 1, 30);
  const row = (id: string, over: object = {}) => ({ id, amount: 76000, direction: 'debit', accountRef: 'a1', billSplitId: null, occurredAt: new Date(2026, 7, 3, 12, 0), ...over });
  const ids = findBillDebitCandidates([
    row('far'), row('near', { occurredAt: new Date(2026, 7, 3, 12, 1) }), row('done', { billSplitId: 'x' }),
    row('other', { accountRef: 'a2' }), row('amt', { amount: 1 }), row('old', { occurredAt: new Date(2026, 6, 25) }),
  ], { billTotal: 76000, occurredAt: at, paidByAccountId: 'a1' });
  expect(ids).toEqual(['near', 'far']);
});

async function setup(total = 76000) {
  const db = await makeTestDb();
  const cats = await db.get<Category>('categories').query().fetch();
  const food = cats.find(c => !c.systemKey)!;
  const when = new Date();
  const acct = await db.write(() => db.get<OwnAccount>('own_accounts').create(a => { a.label = 'HDFC'; a.type = 'bank'; }));
  const orig = await db.write(() => db.get<Transaction>('transactions').create(t => {
    Object.assign(t, { rawCaptureText: 'x', captureChannel: 'sms', sourcePackage: 'p', amount: total, direction: 'debit', merchantRaw: 'Cafe', categoryId: food.id,
      status: 'categorized', accountRef: acct.id, accountRefType: 'own_account', occurredAt: when });
  }));
  const bill = await saveBill({ items: [{ name: 'Pizza', price: 60000, quantity: 1 }, { name: 'Coke', price: 12000, quantity: 1 }], tax: 4000, tip: 0, total }, null, db);
  await db.write(() => bill.update(b => { b.occurredAt = when; }));
  const items = await loadBillItems(bill.id, db);
  return { db, cats, food, acct, orig, bill, items };
}

test('createSplit: user share only counts; original excluded; credits linked; one batch', async () => {
  const { db, cats, food, acct, orig, bill, items } = await setup();
  const [pizza, coke] = items;
  const cand = await loadBillDebitCandidates(bill.id, db);
  expect(cand.map(c => c.id)).toEqual([orig.id]);
  const { adjustmentId, shares } = await createSplit({
    billId: bill.id,
    people: [{ key: ME, name: 'Me', contactId: null }, { key: 'r', name: 'Ramesh', contactId: null }],
    assignments: { [pizza!.id]: [ME, 'r'], [coke!.id]: ['r'] },
    paidBy: { type: 'own_account', accountId: acct.id }, categoryId: food.id, originalDebitId: orig.id,
  }, db);
  expect(shares.map(s => s.total)).toEqual([31667, 44333]); // 30000 + 4000*30000/72000 ; 42000 + 2333
  const all = await db.get<Transaction>('transactions').query().fetch();
  const adj = all.find(t => t.id === adjustmentId)!;
  expect(adj).toMatchObject({ direction: 'debit', amount: 31667, categoryId: food.id, accountRef: null });
  const credit = all.find(t => t.direction === 'credit')!;
  expect(credit).toMatchObject({ amount: 44333, linkedTransactionId: adjustmentId, accountRef: null });
  expect(all.find(t => t.id === orig.id)!.billSplitId).toBe(bill.id);
  expect(all.find(t => t.id === orig.id)!.status).toBe('categorized'); // M3: reconciled original leaves needs_review
  expect(notifee.cancelNotification).toHaveBeenCalledWith(`fallback-${orig.id}`);
  expect(await new CaptureService(db).applyCategory(orig.id, food.id, 'app')).toBe(false); // M5: bill-split rows are locked
  const key = Object.fromEntries(cats.map(c => [c.id, c.systemKey ?? undefined]));
  expect(monthlySpend(all, monthKey(adj.occurredAt), key)).toBe(31667);
  const parts = await db.get<BillSplitParticipant>('bill_split_participants').query().fetch();
  expect(parts.map(p => p.amountOwed).sort((a, b) => a! - b!)).toEqual([31667, 44333]);
  expect((await db.get<BillSplit>('bill_splits').find(bill.id)).paidByType).toBe('own_account');
  const recs = await db.get<any>('receivables').query().fetch(); // owed-to-me entry for Ramesh only, not me
  expect(recs).toHaveLength(1);
  expect(recs[0]).toMatchObject({ personName: 'Ramesh', amount: 44333, amountRepaid: 0, source: 'bill_split', billSplitId: bill.id });
  await expect(createSplit({ billId: bill.id, people: [{ key: ME, name: 'Me', contactId: null }], assignments: {}, paidBy: { type: 'me' }, categoryId: food.id, originalDebitId: null }, db)).rejects.toThrow('already split');
});

test('createSplit blocks unassigned items and writes nothing; cash payer needs no original', async () => {
  const { db, food, bill, items } = await setup();
  const base = { billId: bill.id, people: [{ key: ME, name: 'Me', contactId: null }], paidBy: { type: 'me' as const }, categoryId: food.id, originalDebitId: null };
  await expect(createSplit({ ...base, assignments: { [items[0]!.id]: [ME] } }, db)).rejects.toThrow('unassigned');
  expect(await db.get<Transaction>('transactions').query(Q.where('merchant_raw', 'Bill split (your share)')).fetchCount()).toBe(0);
  await createSplit({ ...base, assignments: { [items[0]!.id]: [ME], [items[1]!.id]: [ME] } }, db);
  expect(await db.get<Transaction>('transactions').query(Q.where('merchant_raw', 'Bill split (your share)')).fetchCount()).toBe(1);
});

test.each([['gap (total > items+tax)', 80000], ['discount (total < items)', 70000]])('createSplit conserves D: %s', async (_n, total) => {
  const { db, cats, food, acct, orig, bill, items } = await setup(total);
  const { adjustmentId, shares } = await createSplit({
    billId: bill.id,
    people: [{ key: ME, name: 'Me', contactId: null }, { key: 'r', name: 'Ramesh', contactId: null }, { key: 'z', name: 'Zed', contactId: null }],
    assignments: { [items[0]!.id]: [ME, 'r', 'z'], [items[1]!.id]: ['r'] },
    paidBy: { type: 'own_account', accountId: acct.id }, categoryId: food.id, originalDebitId: orig.id,
  }, db);
  expect(shares.reduce((a, s) => a + s.total, 0)).toBe(total);
  const all = await db.get<Transaction>('transactions').query().fetch();
  const adj = all.find(t => t.id === adjustmentId)!;
  const credits = all.filter(t => t.direction === 'credit');
  expect(credits).toHaveLength(2); // multiple settlement credits, all linked to the adjustment
  expect(credits.every(t => t.linkedTransactionId === adjustmentId)).toBe(true);
  expect(adj.amount + credits.reduce((a, t) => a + t.amount, 0)).toBe(total);
  const key = Object.fromEntries(cats.map(c => [c.id, c.systemKey ?? undefined]));
  expect(monthlySpend(all, monthKey(adj.occurredAt), key)).toBe(adj.amount);
});

test('createSplit rejects duplicate keys and an already-reconciled original', async () => {
  const { db, food, acct, orig, bill, items } = await setup();
  const a = { [items[0]!.id]: [ME], [items[1]!.id]: [ME] };
  await expect(createSplit({ billId: bill.id, people: [{ key: ME, name: 'Me', contactId: null }, { key: 'x', name: 'A', contactId: null }, { key: 'x', name: 'B', contactId: null }], assignments: a, paidBy: { type: 'me' }, categoryId: food.id, originalDebitId: null }, db)).rejects.toThrow('duplicate');
  await db.write(() => orig.update(t => { t.billSplitId = 'other'; }));
  await expect(createSplit({ billId: bill.id, people: [{ key: ME, name: 'Me', contactId: null }], assignments: a, paidBy: { type: 'own_account', accountId: acct.id }, categoryId: food.id, originalDebitId: orig.id }, db)).rejects.toThrow('not reconcilable');
});

test('createSplit creates no receivable for a participant with a zero share', async () => {
  const { db, food, bill, items } = await setup();
  await createSplit({
    billId: bill.id,
    people: [{ key: ME, name: 'Me', contactId: null }, { key: 'r', name: 'Ramesh', contactId: null }, { key: 'z', name: 'Zed', contactId: null }],
    assignments: { [items[0]!.id]: [ME, 'r'], [items[1]!.id]: ['r'] },
    paidBy: { type: 'me' }, categoryId: food.id, originalDebitId: null,
  }, db);
  const recs = await db.get<any>('receivables').query().fetch();
  expect(recs.map((x: any) => x.personName)).toEqual(['Ramesh']);
});

test('undoSplit removes everything the split made and counts the payment in full again', async () => {
  const { db, cats, food, acct, orig, bill, items } = await setup();
  const keys = Object.fromEntries(cats.map(c => [c.id, c.systemKey]));
  const spend = async () => monthlySpend(await db.get<Transaction>('transactions').query().fetch(), monthKey(new Date()), keys);
  const other = await addReceivable({ personName: 'Ramesh', amount: 5000 }, db); // not from the bill
  await createSplit({
    billId: bill.id, people: [{ key: ME, name: 'Me', contactId: null }, { key: 'r', name: 'Ramesh', contactId: null }],
    assignments: { [items[0]!.id]: [ME, 'r'], [items[1]!.id]: ['r'] },
    paidBy: { type: 'own_account', accountId: acct.id }, categoryId: food.id, originalDebitId: orig.id,
  }, db);
  expect(await spend()).toBe(31667);
  const pay = await db.write(() => db.get<Transaction>('transactions').create(t => {
    Object.assign(t, { rawCaptureText: 'x', captureChannel: 'sms', sourcePackage: 'p', amount: 49333, direction: 'credit', merchantRaw: 'Ramesh', categoryId: food.id, status: 'categorized', occurredAt: new Date() });
  }));
  await applyRepayment(pay.id, 'ramesh', db); // covers the bill and the other entry
  expect(outstanding(other)).toBe(0);
  const adjustment = (await db.get<Transaction>('transactions').query(Q.where('source_package', 'bill_split'), Q.where('direction', 'debit')).fetch())[0]!;
  expect((await splitOf(adjustment, db))?.id).toBe(bill.id);
  expect((await splitOf(orig, db))?.id).toBe(bill.id);
  await undoSplit(bill.id, db);
  expect(await spend()).toBe(76000);
  expect(orig.billSplitId).toBeNull();
  expect(outstanding(other)).toBe(5000);
  expect([pay.repayment, keys[pay.categoryId]]).toEqual(['', 'money_received']);
  for (const t of ['bill_splits', 'bill_split_items', 'bill_split_participants', 'bill_split_item_assignments']) expect(await db.get(t).query().fetchCount()).toBe(0);
  expect(await db.get('receivables').query().fetchCount()).toBe(1);
  expect(await db.get('transactions').query().fetchCount()).toBe(2);
});
