import { makeTestDb } from '@/test/db';
import { CaptureService } from '../CaptureService';
import Transaction from '@/db/models/Transaction';
import { createOwnAccount } from '@/accounts/OwnAccountService';

const SMS = 'Received Rs.800.00 in your Kotak Bank AC X4321 from friend-1@ybl on 23-07-26.UPI Ref:100000000001.';
const T = new Date(2026, 6, 23).getTime();

test('ingest returns the row, null on merge, and never re-merges a matched row', async () => {
  const db = await makeTestDb();
  const svc = new CaptureService(db);
  const first = await svc.ingest('notification', 'KOTAKB', SMS, T);
  expect(first).not.toBeNull();
  expect(await svc.ingest('sms', 'KOTAKB', SMS, T)).toBeNull();
  const row = await db.get<Transaction>('transactions').find(first!.id);
  expect(row.secondaryCaptureChannel).toBe('sms');
  // already matched (secondary set) -> a third copy is a new row, not another merge
  expect(await svc.ingest('sms', 'KOTAKB', SMS.replace('100000000001', '111111111111'), T)).not.toBeNull();
  expect(await db.get('transactions').query().fetchCount()).toBe(2);
});

test('a notification re-posted after being merged as secondary is not a new row', async () => {
  const db = await makeTestDb();
  const svc = new CaptureService(db);
  expect(await svc.ingest('sms', 'KOTAKB', SMS, T)).not.toBeNull();
  expect(await svc.ingest('notification', 'KOTAKB', SMS, T)).toBeNull(); // merged as secondary
  expect(await svc.ingest('notification', 'KOTAKB', SMS, T + 60_000)).toBeNull(); // re-post
  expect(await db.get('transactions').query().fetchCount()).toBe(1);
});

test('updateUnparsed fills a placeholder row; zero amount / empty merchant keep old values', async () => {
  const db = await makeTestDb();
  const svc = new CaptureService(db);
  const row = (await svc.ingest('sms', 'UNKNOWN', 'gibberish', T))!;
  expect(row.isUnparsed).toBe(true);
  await svc.updateUnparsed(row.id, { amount: 25000, merchantRaw: 'Chai Point', direction: 'credit' });
  const got = await db.get<Transaction>('transactions').find(row.id);
  expect([got.amount, got.merchantRaw, got.direction, got.isUnparsed]).toEqual([25000, 'Chai Point', 'credit', false]);
  await svc.updateUnparsed(row.id, { amount: 0, merchantRaw: '', direction: 'debit' });
  expect([got.amount, got.merchantRaw, got.direction]).toEqual([25000, 'Chai Point', 'debit']);
});

test('an exact re-post from the same source is dropped, placeholders included', async () => {
  const db = await makeTestDb();
  const svc = new CaptureService(db);
  expect(await svc.ingest('notification', 'com.bank.app', 'Paid something', T)).not.toBeNull();
  expect(await svc.ingest('notification', 'com.bank.app', 'Paid something', T + 60_000)).toBeNull();
  expect(await db.get('transactions').query().fetchCount()).toBe(1);
  // same text from another source, or outside the window, is a new capture
  expect(await svc.ingest('notification', 'com.other.app', 'Paid something', T)).not.toBeNull();
  expect(await svc.ingest('notification', 'com.bank.app', 'Paid something', T + 10 * 60_000)).not.toBeNull();
});

test('merging a placeholder into an unattributed survivor adopts the placeholder account', async () => {
  const db = await makeTestDb();
  const svc = new CaptureService(db);
  const acc = await createOwnAccount({ label: 'A', type: 'bank', openingBalance: 10000 }, db);
  const survivor = (await svc.ingest('sms', 'KOTAKB', SMS, T))!;
  await db.write(() => db.get<Transaction>('transactions').find(survivor.id).then(s => s.update(t => { t.accountRef = null; t.accountRefType = null; })));
  const ph = (await svc.ingest('notification', 'UNKNOWN', 'gibberish', T))!;
  await db.write(() => ph.update(t => { t.accountRef = acc.id; t.accountRefType = 'own_account'; }));
  const id = await svc.updateUnparsed(ph.id, { amount: 80000, merchantRaw: 'friend-1@ybl', direction: 'credit' });
  expect(id).toBe(survivor.id);
  const got = await db.get<Transaction>('transactions').find(id);
  expect([got.accountRef, got.accountRefType]).toEqual([acc.id, 'own_account']);
});

test('ingest merge: survivor with no account adopts the incoming capture account; balance debited once', async () => {
  const db = await makeTestDb();
  const svc = new CaptureService(db);
  const acc = await createOwnAccount({ label: 'A', type: 'bank', openingBalance: 100000, linkedSourceSmsSender: 'KOTAKB' }, db);
  const n = (await svc.ingest('notification', 'KOTAKB', SMS, T))!;
  expect(n.accountRef).toBeNull();
  expect(await svc.ingest('sms', 'KOTAKB', SMS, T)).toBeNull();
  const got = await db.get<Transaction>('transactions').find(n.id);
  expect([got.accountRef, got.accountRefType]).toEqual([acc.id, 'own_account']);
  // SMS is a credit of 800.00 = 80000 paise, counted once
  expect((await db.get<any>('own_accounts').find(acc.id)).currentBalance).toBe(180000);
});

test('merge never overwrites the survivor existing account (ingest and updateUnparsed)', async () => {
  const db = await makeTestDb();
  const svc = new CaptureService(db);
  const a = await createOwnAccount({ label: 'A', type: 'bank', openingBalance: 0, linkedSourceNotificationPackage: 'KOTAKB' }, db);
  const b = await createOwnAccount({ label: 'B', type: 'bank', openingBalance: 0, linkedSourceSmsSender: 'KOTAKB' }, db);
  const n = (await svc.ingest('notification', 'KOTAKB', SMS, T))!;
  expect(n.accountRef).toBe(a.id);
  expect(await svc.ingest('sms', 'KOTAKB', SMS, T)).toBeNull();
  expect((await db.get<Transaction>('transactions').find(n.id)).accountRef).toBe(a.id);
  // updateUnparsed path
  const SMS2 = SMS.replace('100000000001', '222222222222');
  const s2 = (await svc.ingest('notification', 'KOTAKB', SMS2, T))!;
  const ph = (await svc.ingest('notification', 'UNKNOWN', 'gibberish', T))!;
  await db.write(() => ph.update(t => { t.accountRef = b.id; t.accountRefType = 'own_account'; }));
  const id = await svc.updateUnparsed(ph.id, { amount: 80000, merchantRaw: 'friend-1@ybl', direction: 'credit' });
  expect(id).toBe(s2.id);
  expect((await db.get<Transaction>('transactions').find(id)).accountRef).toBe(a.id);
});

test('received money is filed as Money Received, not left for review', async () => {
  const db = await makeTestDb();
  const row = (await new CaptureService(db).ingest('sms', 'KOTAKB', SMS, T))!;
  const got = await db.get<Transaction>('transactions').find(row.id);
  const received = (await db.get<any>('categories').query().fetch()).find((c: any) => c.systemKey === 'money_received');
  expect([got.direction, got.status, got.categoryId]).toEqual(['credit', 'categorized', received.id]);
});
