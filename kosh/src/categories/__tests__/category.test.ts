import { makeTestDb } from '@/test/db';
import { addCategory, deleteCategory, renameCategory } from '../CategoryService';
import { deleteContact, updateContact } from '@/contacts/ContactService';
import { deleteOwnAccount, setCurrentBalance } from '@/accounts/OwnAccountService';
import { recomputeAll } from '@/accounts/BalanceService';
import type Category from '@/db/models/Category';

const txn = (t: any, cat: string, extra: any = {}) => Object.assign(t, {
  amount: 1, direction: 'debit', categoryId: cat, rawCaptureText: 'x', captureChannel: 'manual_entry', sourcePackage: 'p', merchantRaw: 'm',
  status: 'categorized', occurredAt: new Date(), ...extra,
});

test('add rejects empty and case-insensitive duplicates; rename keeps system_key', async () => {
  const db = await makeTestDb();
  const c = await addCategory('  Pets ', db);
  expect(c.name).toBe('Pets'); expect(c.systemKey).toBeNull();
  await expect(addCategory('', db)).rejects.toThrow();
  await expect(addCategory('pets', db)).rejects.toThrow(/exists/);
  await renameCategory(c.id, 'Pet care', db);
  expect((await db.get<Category>('categories').find(c.id)).name).toBe('Pet care');
  const sys = (await db.get<Category>('categories').query().fetch()).find(x => x.systemKey)!;
  await expect(renameCategory(sys.id, 'Foo', db)).rejects.toThrow();
  await expect(deleteCategory(sys.id, db)).rejects.toThrow();
});

test('delete category: txns -> uncategorized/needs_review, budgets, map rows, contact default cleared', async () => {
  const db = await makeTestDb();
  const c = await addCategory('Pets', db);
  const unc = (await db.get<Category>('categories').query().fetch()).find(x => x.systemKey === 'uncategorized')!;
  await db.write(async () => {
    await db.get<any>('transactions').create(t => txn(t, c.id));
    await db.get<any>('budgets').create(b => { b.categoryId = c.id; b.month = '2026-01'; b.amount = 5; });
    await db.get<any>('category_merchant_map').create(m => { m.merchantKey = 'k'; m.categoryId = c.id; m.source = 'llm'; });
    await db.get<any>('contacts').create(k => { k.label = 'a'; k.vpaOrAccountRef = 'a@b'; k.defaultCategoryId = c.id; k.usedForMoneySent = true; k.usedForBillSplit = false; k.isFamily = false; });
  });
  await deleteCategory(c.id, db);
  const t = (await db.get<any>('transactions').query().fetch())[0];
  expect(t.categoryId).toBe(unc.id); expect(t.status).toBe('needs_review');
  expect(await db.get('budgets').query().fetchCount()).toBe(0);
  expect(await db.get('category_merchant_map').query().fetchCount()).toBe(0);
  expect((await db.get<any>('contacts').query().fetch())[0].defaultCategoryId).toBeNull();
  expect(await db.get('categories').query().fetchCount()).toBeGreaterThan(0);
});

test('delete contact nulls counterparty link, keeps category; account delete blocked when referenced', async () => {
  const db = await makeTestDb();
  const cat = (await db.get<Category>('categories').query().fetch())[0];
  let kid = ''; 
  await db.write(async () => {
    kid = (await db.get<any>('contacts').create(k => { k.label = 'a'; k.vpaOrAccountRef = 'a@b'; k.usedForMoneySent = true; k.usedForBillSplit = false; k.isFamily = false; })).id;
    await db.get<any>('own_accounts').create(a => { a._raw.id = 'acc1'; a.label = 'H'; a.type = 'bank'; });
    await db.get<any>('own_accounts').create(a => { a._raw.id = 'acc2'; a.label = 'W'; a.type = 'wallet'; });
    await db.get<any>('transactions').create(t => txn(t, cat.id, { counterpartyContactId: kid, accountRef: 'acc1', accountRefType: 'own_account' }));
  });
  await deleteContact(kid, db);
  const t = (await db.get<any>('transactions').query().fetch())[0];
  expect(t.counterpartyContactId).toBeNull(); expect(t.categoryId).toBe(cat.id);
  expect(await db.get('contacts').query().fetchCount()).toBe(0);
  expect(await deleteOwnAccount('acc1', db)).toBe(false);
  expect(await deleteOwnAccount('acc2', db)).toBe(true);
  expect(await db.get('own_accounts').query().fetchCount()).toBe(1);
});

test('delete contact nulls bill-split participant links; account blocked by bill split; set current balance survives recompute; updateContact', async () => {
  const db = await makeTestDb();
  const cat = (await db.get<Category>('categories').query().fetch())[0];
  let kid = '';
  await db.write(async () => {
    kid = (await db.get<any>('contacts').create(k => { k.label = 'a'; k.vpaOrAccountRef = 'a@b'; k.usedForMoneySent = true; k.usedForBillSplit = false; k.isFamily = false; })).id;
    await db.get<any>('own_accounts').create(a => { a._raw.id = 'acc1'; a.label = 'H'; a.type = 'bank'; a.openingBalance = 100; });
    await db.get<any>('bill_splits').create(b => { b._raw.id = 's1'; b.totalAmount = 10; b.paidBy = 'acc1'; b.paidByType = 'own_account'; b.occurredAt = new Date(); });
    await db.get<any>('bill_split_participants').create(p => { p.billSplitId = 's1'; p.name = 'x'; p.linkedContactId = kid; });
    await db.get<any>('transactions').create(t => txn(t, cat.id, { accountRef: 'acc1', accountRefType: 'own_account', amount: 30 }));
  });
  await setCurrentBalance('acc1', 5000, db);
  expect((await db.get<any>('own_accounts').find('acc1')).openingBalance).toBe(100);
  const adj = (await db.get<any>('transactions').query().fetch()).find((t: any) => t.merchantRaw === 'Balance adjustment');
  expect([adj.direction, adj.amount, adj.categoryId]).toEqual(['credit', 4930, (await db.get<Category>('categories').query().fetch()).find(c => c.name === 'Other')!.id]);
  await recomputeAll(db);
  expect((await db.get<any>('own_accounts').find('acc1')).currentBalance).toBe(5000);
  expect(await deleteOwnAccount('acc1', db)).toBe(false);
  await updateContact(kid, { label: ' b ', vpaOrAccountRef: 'z@y', defaultCategoryId: cat.id, usedForMoneySent: false, usedForBillSplit: true }, db);
  const k = await db.get<any>('contacts').find(kid);
  expect([k.label, k.vpaOrAccountRef, k.defaultCategoryId, k.usedForMoneySent, k.usedForBillSplit]).toEqual(['b', 'z@y', cat.id, false, true]);
  await deleteContact(kid, db);
  expect((await db.get<any>('bill_split_participants').query().fetch())[0].linkedContactId).toBeNull();
});

test('account referenced only by a bill split cannot be deleted', async () => {
  const db = await makeTestDb();
  await db.write(async () => {
    await db.get<any>('own_accounts').create(a => { a._raw.id = 'acc1'; a.label = 'H'; a.type = 'bank'; });
    await db.get<any>('bill_splits').create(b => { b.totalAmount = 10; b.paidBy = 'acc1'; b.paidByType = 'own_account'; b.occurredAt = new Date(); });
  });
  expect(await deleteOwnAccount('acc1', db)).toBe(false);
});
