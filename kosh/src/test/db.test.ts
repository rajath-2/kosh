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
  expect(await db.get('categories').query().fetchCount()).toBe(10);
});

test('a DB from before Money Received gets it, and its received money moves there once', async () => {
  const { ensureSystemCategories } = require('@/db/seed');
  const db = await makeTestDb();
  const cats = await db.get<any>('categories').query().fetch();
  const other = cats.find((c: any) => c.name === 'Other');
  const internal = cats.find((c: any) => c.systemKey === 'internal_transfer');
  const old = cats.find((c: any) => c.systemKey === 'money_received');
  const mk = (direction: string, categoryId: string) => db.get<any>('transactions').create((t: any) => {
    t.rawCaptureText = ''; t.captureChannel = 'sms'; t.sourcePackage = 's'; t.amount = 100; t.direction = direction;
    t.categoryId = categoryId; t.merchantRaw = 'm'; t.status = 'categorized'; t.occurredAt = new Date();
  });
  const [salary, transfer, spend] = await db.write(async () => {
    await old.destroyPermanently(); // as on 1.0.4
    return [await mk('credit', other.id), await mk('credit', internal.id), await mk('debit', other.id)];
  });
  await ensureSystemCategories(db);
  const received = (await db.get<any>('categories').query().fetch()).find((c: any) => c.systemKey === 'money_received');
  expect(received).toBeTruthy();
  const cat = async (r: any) => (await db.get<any>('transactions').find(r.id)).categoryId;
  expect([await cat(salary), await cat(transfer), await cat(spend)]).toEqual([received.id, internal.id, other.id]);
  // later choices stick: a credit re-filed to Other isn't moved again
  await db.write(async () => { const t = await db.get<any>('transactions').find(salary.id); await t.update((x: any) => { x.categoryId = other.id; }); });
  await ensureSystemCategories(db);
  expect(await cat(salary)).toBe(other.id);
});
