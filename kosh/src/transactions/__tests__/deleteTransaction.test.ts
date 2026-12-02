import { makeTestDb } from '@/test/db';
import notifee from 'react-native-notify-kit';
import type Transaction from '@/db/models/Transaction';
import type Category from '@/db/models/Category';
import { createOwnAccount } from '@/accounts/OwnAccountService';
import { deleteTransaction, setNote, setMerchantName, BILL_SPLIT_DELETE_REFUSAL } from '../TransactionService';
import { merchantName } from '@/format/merchantName';

async function setup() {
  const db = await makeTestDb();
  const cats = await db.get<Category>('categories').query().fetch();
  const cat = (k: string) => cats.find(c => c.systemKey === k || c.name === k)!.id;
  const acc = await createOwnAccount({ label: 'A', type: 'bank', openingBalance: 10000 }, db);
  const mk = (o: Partial<Transaction>) => db.write(() => db.get<Transaction>('transactions').create(t => {
    Object.assign(t, {
      rawCaptureText: 'x', captureChannel: 'sms', sourcePackage: 'p', amount: 1000, direction: 'debit', merchantRaw: 'M',
      categoryId: cat('Food'), status: 'categorized', occurredAt: new Date(), accountRef: acc.id, accountRefType: 'own_account', ...o,
    });
  }));
  return { db, cat, acc, mk };
}

test('deletes a row, recomputes its account balance and cancels its fallback', async () => {
  const { db, acc, mk } = await setup();
  const t = await mk({});
  expect(await deleteTransaction(t.id, db)).toBeNull();
  expect(await db.get('transactions').query().fetchCount()).toBe(0);
  expect((await db.get<any>('own_accounts').find(acc.id)).currentBalance).toBe(10000);
  expect(notifee.cancelNotification).toHaveBeenCalledWith(`fallback-${t.id}`);
});

test('deleting one leg of a paired transfer leaves the other unlinked; a credit leg becomes Money Received', async () => {
  const { db, cat, mk } = await setup();
  const debit = await mk({ categoryId: cat('internal_transfer') });
  const credit = await mk({ categoryId: cat('internal_transfer'), direction: 'credit', linkedTransactionId: debit.id });
  await db.write(() => debit.update(t => { t.linkedTransactionId = credit.id; }));
  expect(await deleteTransaction(debit.id, db)).toBeNull();
  const left = await db.get<Transaction>('transactions').find(credit.id);
  expect([left.linkedTransactionId, left.status, left.categoryId]).toEqual([null, 'categorized', cat('money_received')]);
});

test('bill-split rows are refused and nothing changes', async () => {
  const { db, cat, mk } = await setup();
  const adjustment = await mk({ accountRef: null, accountRefType: null });
  const settlement = await mk({ categoryId: cat('settlement'), direction: 'credit', linkedTransactionId: adjustment.id, accountRef: null, accountRefType: null });
  const reconciled = await mk({ billSplitId: 'bill1' });
  for (const t of [adjustment, settlement, reconciled]) expect(await deleteTransaction(t.id, db)).toBe(BILL_SPLIT_DELETE_REFUSAL);
  expect(await db.get('transactions').query().fetchCount()).toBe(3);
});

test('the adjustment row of a me-only split (no settlement credits) is refused', async () => {
  const { db, mk } = await setup();
  const adjustment = await mk({ sourcePackage: 'bill_split', accountRef: null, accountRefType: null });
  expect(await deleteTransaction(adjustment.id, db)).toBe(BILL_SPLIT_DELETE_REFUSAL);
  expect(await db.get('transactions').query().fetchCount()).toBe(1);
});

test('setNote stores a trimmed note; blank clears it', async () => {
  const { db, mk } = await setup();
  const t = await mk({});
  await setNote(t.id, '  coffee powder ', db);
  expect((await db.get<Transaction>('transactions').find(t.id)).note).toBe('coffee powder');
  await setNote(t.id, '   ', db);
  expect((await db.get<Transaction>('transactions').find(t.id)).note).toBeNull();
});

test('an unnamed credit shows a fallback until the user names its sender', async () => {
  const { db, mk } = await setup();
  const t = await mk({ direction: 'credit', merchantRaw: '' });
  expect(merchantName(t.merchantRaw, t.direction)).toBe('UPI credit');
  expect(merchantName('', 'debit')).toBe('UPI payment');
  await setMerchantName(t.id, '  Asha K ', db);
  const named = await db.get<Transaction>('transactions').find(t.id);
  expect(merchantName(named.merchantRaw, named.direction)).toBe('Asha K');
});
