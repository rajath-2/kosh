import Category from '@/db/models/Category';
import Transaction from '@/db/models/Transaction';
import { makeTestDb } from './db';

test('real WatermelonDB models work under jest (decorators + LokiJS)', async () => {
  const db = await makeTestDb(false);
  const cat = await db.write(() => db.get<Category>('categories').create(c => { c.name = 'Food'; }));
  const txn = await db.write(() => db.get<Transaction>('transactions').create(t => {
    t.rawCaptureText = 'x'; t.captureChannel = 'sms'; t.sourcePackage = 'p'; t.amount = 500;
    t.direction = 'debit'; t.merchantRaw = 'M'; t.categoryId = cat.id; t.status = 'needs_review';
    t.occurredAt = new Date(1000);
  }));
  const back = await db.get<Transaction>('transactions').find(txn.id);
  expect(back.amount).toBe(500);
  expect(back.occurredAt.getTime()).toBe(1000);
  expect(back.secondaryCaptureText).toBeNull();
  expect((await back.category).name).toBe('Food');
});

test('seeded DB has system categories', async () => {
  const db = await makeTestDb();
  expect(await db.get('categories').query().fetchCount()).toBe(9);
});
