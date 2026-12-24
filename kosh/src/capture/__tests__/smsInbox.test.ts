import AsyncStorage from '@react-native-async-storage/async-storage';
import notifee from 'react-native-notify-kit';
import { makeTestDb } from '@/test/db';
import { createOwnAccount } from '@/accounts/OwnAccountService';
import { recomputeAll } from '@/accounts/BalanceService';
import type OwnAccount from '@/db/models/OwnAccount';
import type Transaction from '@/db/models/Transaction';
import { deleteTransaction, editTransaction } from '@/transactions/TransactionService';
import { CaptureService } from '../CaptureService';
import { getSmsScannedAt, setSmsCaptureOn, setSmsScannedAt } from '../captureSettings';
import { catchUpSms, importPastSms, importSms, type InboxSms } from '../smsInbox';

const DAY = 24 * 60 * 60 * 1000;
const at = (daysAgo: number) => Date.now() - daysAgo * DAY;
const two = (n: number) => String(n).padStart(2, '0');
const sms = (to: string, ref: string, amt: string, daysAgo: number, sender = 'AD-KOTAKB-S'): InboxSms => {
  const d = new Date(at(daysAgo));
  return { sender, date: d.getTime(), body: `Sent Rs.${amt} from Kotak Bank AC X4321 to ${to} on ${two(d.getDate())}-${two(d.getMonth() + 1)}-${two(d.getFullYear() % 100)}.UPI Ref ${ref}.` };
};
const inbox = (list: InboxSms[]) => async (since: number) => list.filter(m => m.date >= since);
beforeEach(async () => { await AsyncStorage.clear(); jest.clearAllMocks(); });

const count = (db: any) => db.get('transactions').query().fetchCount();

test('imports bank SMS once: repeating it, editing or deleting a row brings nothing back', async () => {
  const db = await makeTestDb();
  const read = inbox([sms('a@ybl', '100000000001', '50.00', 20), sms('b@ybl', '100000000002', '70.00', 10)]);
  expect(await importPastSms(30, db, read)).toEqual({ added: 2, toFill: 0, unread: 0 });
  expect(await importPastSms(30, db, read)).toEqual({ added: 0, toFill: 0, unread: 0 });
  const [a, b] = await db.get<Transaction>('transactions').query().fetch();
  await editTransaction(a.id, { amount: 123, merchantRaw: 'Fixed', occurredAt: new Date(at(1)), accountRef: null }, db);
  await deleteTransaction(b.id, db);
  expect(await importPastSms(30, db, read)).toEqual({ added: 0, toFill: 0, unread: 0 });
  expect(await count(db)).toBe(1);
  expect(notifee.displayNotification).not.toHaveBeenCalled(); // old payments never prompt
});

test('a payment captured live is not imported again; personal senders and OTPs never are', async () => {
  const db = await makeTestDb();
  const m = sms('a@ybl', '100000000001', '50.00', 2);
  await new CaptureService(db).ingest('sms', m.sender, m.body, m.date);
  const personal = { ...sms('a@ybl', '100000000009', '99.00', 2), sender: '+919800000000' };
  const otp = { sender: 'AD-KOTAKB-S', date: at(1), body: '123456 is your OTP for Rs.50.00' };
  expect((await importSms(at(30), 5, db, inbox([m, personal, otp]))).added).toBe(0);
  expect(await count(db)).toBe(1);
});

test('messages Kosh cannot read: only the newest few are added to fill in, the rest are counted', async () => {
  const db = await makeTestDb();
  const list = Array.from({ length: 8 }, (_, i) => ({ sender: 'AD-HDFCBK-S', date: at(20 - i), body: `Rs ${100 + i}.00 debited from A/c XX4321 weird format ${i}` }));
  expect(await importPastSms(30, db, inbox(list))).toEqual({ added: 0, toFill: 5, unread: 3 });
});

test("importing older spending doesn't change today's balance; spending after the account was added does", async () => {
  const db = await makeTestDb();
  const acc = await createOwnAccount({ label: 'K', accountTail: '4321', type: 'bank', openingBalance: 100000, linkedSourceSmsSender: 'KOTAK' }, db);
  const balance = async () => { await recomputeAll(db); return (await db.get<OwnAccount>('own_accounts').find(acc.id)).currentBalance; };
  await importPastSms(30, db, inbox([sms('a@ybl', '100000000001', '50.00', 20)]));
  expect(await balance()).toBe(100000);
  const later = sms('b@ybl', '100000000002', '70.00', 0);
  await new CaptureService(db).ingest('sms', later.sender, later.body, Date.now() + 1000);
  expect(await balance()).toBe(93000);
});

test('rows older than the account that already counted keep the balance where it was', async () => {
  const db = await makeTestDb();
  const acc = await createOwnAccount({ label: 'K', accountTail: '4321', type: 'bank', openingBalance: 100000, linkedSourceSmsSender: 'KOTAK' }, db);
  const old = sms('a@ybl', '100000000001', '50.00', 5);
  await new CaptureService(db).ingest('sms', old.sender, old.body, old.date); // lowers it to 95000
  await importPastSms(30, db, inbox([old, sms('b@ybl', '100000000002', '70.00', 9)]));
  await recomputeAll(db);
  expect((await db.get<OwnAccount>('own_accounts').find(acc.id)).currentBalance).toBe(95000);
});

test('catch-up: the first run only marks the time, later ones add what was missed, off reads nothing', async () => {
  const db = await makeTestDb();
  const read = jest.fn(inbox([sms('old@ybl', '100000000001', '50.00', 20), sms('missed@ybl', '100000000002', '70.00', 1)]));
  await catchUpSms(db, read);
  expect(read).not.toHaveBeenCalled();
  expect(await getSmsScannedAt()).toBeGreaterThan(0);
  await setSmsScannedAt(at(2));
  await catchUpSms(db, read);
  expect((await db.get<Transaction>('transactions').query().fetch()).map(t => t.merchantRaw)).toEqual(['missed@ybl']);
  await setSmsCaptureOn(false); read.mockClear();
  await catchUpSms(db, read);
  expect(read).not.toHaveBeenCalled();
});

test('a large import saves in a few steps, not one per message: each save redraws every open screen', async () => {
  const db = await makeTestDb();
  const adapter = db.adapter as unknown as { batch: (...a: unknown[]) => Promise<void> };
  const batch = jest.spyOn(adapter, 'batch');
  const list = Array.from({ length: 300 }, (_, i) => sms(`p${i % 40}@ybl`, String(100000000001 + i), `${10 + (i % 25)}.00`, 300 - i));
  expect((await importPastSms(365, db, inbox(list))).added).toBe(300);
  expect(batch.mock.calls.length).toBeLessThan(10);
});

test('both SMS a bank sends for one payment become one row in a large import', async () => {
  const db = await makeTestDb();
  const m = sms('a@ybl', '100000000001', '50.00', 5);
  const twin = { ...m, sender: 'AD-KOTAKD-S', date: m.date + 60_000, body: `${m.body} Thank you` };
  expect((await importPastSms(30, db, inbox([m, twin]))).added).toBe(1);
  expect((await db.get<Transaction>('transactions').query().fetch())[0].captureSources!.split('\n')).toHaveLength(2);
  expect((await importPastSms(30, db, inbox([m, twin]))).added).toBe(0);
});

test('rows left open by an import that was cut off are filed by the next one', async () => {
  const db = await makeTestDb();
  const got = { ...sms('a@ybl', '100000000001', '50.00', 5), body: 'Received Rs.80.00 in your Kotak Bank AC X4321 from b@ybl on 23-07-26.UPI Ref:100000000001.' };
  const row = (await new CaptureService(db).ingest('sms', got.sender, got.body, got.date, true))!; // app closed before finishQuiet
  expect(row.status).toBe('needs_review');
  await importPastSms(30, db, inbox([got, sms('c@ybl', '100000000002', '70.00', 1)]));
  expect(row.status).toBe('categorized');
});
