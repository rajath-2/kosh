import { attributeSource, createOwnAccount } from '../OwnAccountService';
import { CaptureService } from '@/capture/CaptureService';
import { makeTestDb } from '@/test/db';
import type Transaction from '@/db/models/Transaction';

const accounts = [
  { id: 'a1', linkedSourceSmsSender: 'BOBSMS', linkedSourceNotificationPackage: null },
  { id: 'a2', linkedSourceSmsSender: 'KOTAKB', linkedSourceNotificationPackage: null },
];

test('SMS from BOBSMS attributes to BoB account', () => {
  expect(attributeSource(accounts, { channel: 'sms', source: 'BOBSMS' })).toBe('a1');
  // DLT-prefixed sender still matches (includes)
  expect(attributeSource(accounts, { channel: 'sms', source: 'AD-BOBSMS-S' })).toBe('a1');
  expect(attributeSource(accounts, { channel: 'sms', source: 'HDFCBK' })).toBeNull(); // not registered
});

test('notification package attributes to matching account', () => {
  const withPkg = [{ id: 'a3', linkedSourceSmsSender: null, linkedSourceNotificationPackage: 'com.google.android.apps.nbu.paisa.user' }];
  expect(attributeSource(withPkg, { channel: 'notification', source: 'com.google.android.apps.nbu.paisa.user' })).toBe('a3');
});

test('no match returns null', () => {
  expect(attributeSource(accounts, { channel: 'sms', source: 'UNKNOWN' })).toBeNull();
});

test('ingest stamps account_ref on the new row for a registered sender', async () => {
  const db = await makeTestDb();
  const acct = await createOwnAccount({ label: 'Kotak', type: 'bank', linkedSourceSmsSender: 'KOTAKB' }, db);
  const svc = new CaptureService(db);
  const hit = await svc.ingest('sms', 'AD-KOTAKB-S', 'Sent Rs.100.00 from Kotak Bank AC X4321 to a@b on 01-01-26.UPI Ref 123456789012', Date.now());
  const miss = await svc.ingest('sms', 'HDFCBK', 'unparseable text', Date.now());
  const fresh = await db.get<Transaction>('transactions').find(hit!.id);
  expect(fresh.accountRef).toBe(acct.id);
  expect(fresh.accountRefType).toBe('own_account');
  expect((await db.get<Transaction>('transactions').find(miss!.id)).accountRef).toBeNull();
});

test('notification capture from a linked package stamps account_ref', async () => {
  const db = await makeTestDb();
  const acct = await createOwnAccount({ label: 'X', type: 'bank', linkedSourceNotificationPackage: 'com.bank.app' }, db);
  const t = await new CaptureService(db).ingest('notification', 'com.bank.app', 'garbage', Date.now());
  expect((await db.get<Transaction>('transactions').find(t!.id)).accountRef).toBe(acct.id);
});

test('createOwnAccount is idempotent on label + last 4', async () => {
  const db = await makeTestDb();
  const a = await createOwnAccount({ label: 'HDFC 1234', accountTail: '1234', type: 'bank' }, db);
  const b = await createOwnAccount({ label: 'HDFC 1234', accountTail: '1234', type: 'bank' }, db);
  expect(b.id).toBe(a.id);
  expect(await db.get('own_accounts').query().fetchCount()).toBe(1);
});
