import AsyncStorage from '@react-native-async-storage/async-storage';
import type { Database } from '@nozbe/watermelondb';
import { makeTestDb } from '@/test/db';
import { createOwnAccount, setCurrentBalance } from '@/accounts/OwnAccountService';
import { recomputeAll } from '@/accounts/BalanceService';
import { createManualEntry } from '@/manual/ManualEntryService';
import { systemCategoryId } from '@/transfers/TransferService';
import type Category from '@/db/models/Category';
import type OwnAccount from '@/db/models/OwnAccount';
import type Transaction from '@/db/models/Transaction';
import { CaptureService } from '../CaptureService';
import { reconcileImports } from '../reconcile';
import { assignAccount, isOverdue, withoutAccount } from '../assignAccount';
import { importPastSms, type InboxSms } from '../smsInbox';

const MIN = 60_000, HOUR = 60 * MIN, DAY = 24 * HOUR;
const GPAY = 'com.google.android.apps.nbu.paisa.user';
const two = (n: number) => String(n).padStart(2, '0');
/** 11:00, `daysAgo` days back: far from midnight, so a test never straddles two days. */
const day = (daysAgo: number) => { const d = new Date(); d.setHours(11, 0, 0, 0); return d.getTime() - daysAgo * DAY; };
const on = (at: number) => { const d = new Date(at); return `${two(d.getDate())}-${two(d.getMonth() + 1)}-${two(d.getFullYear() % 100)}`; };
let ref = 100000000000;
const sent = (amt: string, at: number, to = 'q1@ybl', tail = '4321'): InboxSms => ({ sender: 'AD-KOTAKB-S', date: at, body: `Sent Rs.${amt} from Kotak Bank AC X${tail} to ${to} on ${on(at)}.UPI Ref ${++ref}.` });
const inbox = (list: InboxSms[]) => async () => list;

let db: Database, acc: OwnAccount;
/** As if stored at `at`: by default the row was recorded when it happened. */
const stamp = (r: Transaction | OwnAccount, at: number, updated = at) => db.write(async () => { await r.update(x => { const raw = x._raw as unknown as Record<string, number>; raw.created_at = at; raw.updated_at = updated; }); });
const rows = () => db.get<Transaction>('transactions').query().fetch();
const newest = async (known: Transaction[]) => (await rows()).find(t => !known.includes(t))!;
const food = async () => (await db.get<Category>('categories').query().fetch()).find(c => !c.systemKey)!.id;

beforeEach(async () => {
  await AsyncStorage.clear();
  db = await makeTestDb();
  acc = await createOwnAccount({ label: 'K', accountTail: '4321', type: 'bank', openingBalance: 1_000_000, linkedSourceSmsSender: 'KOTAK' }, db);
  await stamp(acc, day(20));
});

async function typedIn(paise: number, at: number, accountId: string | null = acc.id) {
  const known = await rows();
  await createManualEntry({ uiDirection: 'expense', amountPaise: paise, merchant: 'Lunch', categoryId: await food(), accountId, counterpartyAccountId: null, date: new Date(at) }, db);
  const t = await newest(known); await stamp(t, at); return t;
}
async function fromApp(paise: number, at: number, name = 'Asha Traders', accountRef: string | null = null) {
  const t = await db.write(async () => db.get<Transaction>('transactions').create(x => {
    Object.assign(x, { rawCaptureText: `You paid ${name}`, captureChannel: 'notification', sourcePackage: GPAY, amount: paise, direction: 'debit', merchantRaw: name, status: 'categorized', occurredAt: new Date(at), accountRef, accountRefType: accountRef ? 'own_account' : null });
    x.categoryId = foodId;
  }));
  await stamp(t, at); return t;
}
let foodId = '';
beforeEach(async () => { foodId = await food(); });
async function balanceSetTo(paise: number, at: number) {
  const known = await rows();
  await recomputeAll(db); await setCurrentBalance(acc.id, paise, db);
  const t = await newest(known);
  await db.write(() => t.update(x => { x.occurredAt = new Date(at); }));
  await stamp(t, at); return t;
}
async function money() {
  await recomputeAll(db);
  const all = await rows();
  return { balance: acc.currentBalance, spent: all.reduce((s, t) => s + (t.direction === 'debit' ? t.amount : 0), 0), rows: all.length };
}

test('a missed payment covered by Update balance is not taken off again when it is imported', async () => {
  await balanceSetTo(930_000, day(2)); // two missed payments, 500 + 200
  await importPastSms(30, db, inbox([sent('500.00', day(5))]));
  expect(await money()).toEqual({ balance: 930_000, spent: 70_000, rows: 2 }); // the adjustment now stands for the other 200
  await importPastSms(30, db, inbox([sent('200.00', day(6))]));
  expect(await money()).toEqual({ balance: 930_000, spent: 70_000, rows: 2 }); // nothing left to adjust: only the real payments
  await importPastSms(30, db, inbox([sent('100.00', day(1))])); // after the stated balance: really lowers it
  expect((await money()).balance).toBe(920_000);
});

test('Update balance used again after a double-counting import: both adjustments are put right', async () => {
  const wrong = await balanceSetTo(950_000, day(3)); // missed 500
  const m = sent('500.00', day(5));
  const late = (await new CaptureService(db).ingest('sms', m.sender, m.body, m.date, true))!; // what 1.2.0 did
  await stamp(late, day(2));
  expect((await money()).balance).toBe(900_000);
  const fix = await balanceSetTo(950_000, day(1));
  expect([wrong.amount, fix.amount, fix.direction]).toEqual([50_000, 50_000, 'credit']);
  await reconcileImports(db);
  expect(await money()).toEqual({ balance: 950_000, spent: 50_000, rows: 1 });
});

test('a payment typed in by hand and then imported stays one entry; cash and other days do not match', async () => {
  const lunch = await typedIn(50_000, day(5));
  await typedIn(20_000, day(4), null); // cash
  await typedIn(30_000, day(4));
  expect((await importPastSms(30, db, inbox([sent('500.00', day(5) + 5 * HOUR), sent('200.00', day(4)), sent('300.00', day(3))]))).added).toBe(2);
  expect(await money()).toEqual({ balance: 1_000_000 - 130_000, spent: 150_000, rows: 5 });
  expect([lunch.merchantRaw, lunch.categoryId, lunch.upiRefNo?.length]).toEqual(['Lunch', foodId, 12]); // keeps the user's words
});

test('an app notification whose SMS came hours later stays one entry; a different payee or a second payment does not', async () => {
  await fromApp(50_000, day(5));
  await fromApp(20_000, day(4), 'Ravi Stores');
  const list = [sent('500.00', day(5) + 3 * HOUR), sent('500.00', day(5) + 4 * HOUR), sent('200.00', day(4) + HOUR, 'MEENA K')];
  expect((await importPastSms(30, db, inbox(list))).added).toBe(2);
  expect(await money()).toEqual({ balance: 1_000_000 - 120_000, spent: 140_000, rows: 4 });
  expect((await importPastSms(30, db, inbox(list))).added).toBe(0);
});

test.each([['minutes', 2 * MIN], ['hours', 3 * HOUR]])('Update balance already covered a payment whose account the import fills in (SMS %s later)', async (_, gap) => {
  await fromApp(50_000, day(5)); // counted as spent, but on no account
  await balanceSetTo(950_000, day(2));
  await importPastSms(30, db, inbox([sent('500.00', day(5) + gap)]));
  expect(await money()).toEqual({ balance: 950_000, spent: 50_000, rows: 1 });
});

test('repairs what 1.2.0 imported, once', async () => {
  const release = Date.parse('2026-12-24T20:50:00Z'), at = release - 5 * DAY, imported = release + HOUR;
  await stamp(acc, release - 20 * DAY);
  const row = (over: Partial<Transaction>, created: number, updated = created) => db.write(async () => db.get<Transaction>('transactions').create(x => {
    Object.assign(x, { rawCaptureText: 'x', captureChannel: 'sms', sourcePackage: 'AD-KOTAKB-S', direction: 'debit', merchantRaw: 'q1@ybl', status: 'categorized', accountRef: acc.id, accountRefType: 'own_account', occurredAt: new Date(at) }, over);
    x.categoryId = foodId;
  })).then(t => stamp(t, created, updated));
  await row({ captureChannel: 'manual_entry', sourcePackage: 'manual_entry', merchantRaw: 'Lunch', amount: 10_000 }, at);
  await row({ amount: 10_000 }, imported); // typed in, then imported
  await row({ captureChannel: 'notification', sourcePackage: GPAY, amount: 20_000, secondaryCaptureText: 'y', secondaryCaptureChannel: 'sms' }, at, imported); // got its account from the import
  await row({ amount: 40_000 }, imported); // had been missed
  await row({ captureChannel: 'manual_entry', sourcePackage: 'manual_entry', rawCaptureText: 'Balance adjustment', merchantRaw: 'Balance adjustment', amount: 60_000, occurredAt: new Date(release - DAY) }, release - DAY);
  expect((await money()).balance).toBe(1_000_000 - 140_000);
  expect(await reconcileImports(db)).toBe(1);
  expect(await money()).toEqual({ balance: 1_000_000 - 70_000, spent: 70_000, rows: 3 });
  expect(await reconcileImports(db)).toBe(0);
  expect(await money()).toEqual({ balance: 1_000_000 - 70_000, spent: 70_000, rows: 3 });
});

test('"These were two payments" undoes a wrong match for good', async () => {
  const lunch = await typedIn(50_000, day(5));
  await balanceSetTo(950_000 - 10_000, day(1));
  const m = sent('500.00', day(5) + HOUR);
  await importPastSms(30, db, inbox([m]));
  expect(await new CaptureService(db).splitMerged(lunch.id)).toBe(true);
  for (let i = 0; i < 2; i++) { await reconcileImports(db); await importPastSms(30, db, inbox([m])); }
  expect((await rows()).filter(t => t.amount === 50_000)).toHaveLength(2);
  expect((await money()).balance).toBe(940_000); // still what the user stated
});

test('payments captured as they happened are left alone', async () => {
  await typedIn(50_000, day(5));
  const m = sent('500.00', day(5) + HOUR);
  const live = (await new CaptureService(db).ingest('sms', m.sender, m.body, m.date))!;
  await stamp(live, m.date + 5_000);
  await balanceSetTo(890_000, day(1));
  expect(await reconcileImports(db)).toBe(0);
  expect(await money()).toEqual({ balance: 890_000, spent: 110_000, rows: 3 });
});

test('a transfer typed in by hand, or with one SMS far later, is not spending and income as well', async () => {
  const other = await createOwnAccount({ label: 'K2', accountTail: '8765', type: 'bank', openingBalance: 0, linkedSourceSmsSender: 'KOTAK' }, db);
  await stamp(other, day(20));
  const known = await rows();
  await createManualEntry({ uiDirection: 'transfer', amountPaise: 50_000, merchant: 'Transfer', categoryId: await systemCategoryId('internal_transfer', db), accountId: acc.id, counterpartyAccountId: other.id, date: new Date(day(5)) }, db);
  for (const t of (await rows()).filter(x => !known.includes(x))) await stamp(t, day(5));
  const legs = (amt: string, at: number, gap: number) => {
    const out = sent(amt, at);
    return [out, { sender: 'AD-KOTAKB-S', date: at + gap, body: `Received Rs.${amt} in your Kotak Bank AC X8765 from q9@ybl on ${on(at)}.UPI Ref:${ref}.` }];
  };
  await importPastSms(30, db, inbox([...legs('500.00', day(5) + HOUR, MIN), ...legs('700.00', day(4), 2 * HOUR)]));
  const all = await rows(), internal = await systemCategoryId('internal_transfer', db);
  expect(all).toHaveLength(4);
  for (const t of all) { expect(t.categoryId).toBe(internal); expect(all.find(o => o.id === t.linkedTransactionId)?.linkedTransactionId).toBe(t.id); }
  await recomputeAll(db);
  expect([acc.currentBalance, other.currentBalance]).toEqual([1_000_000 - 120_000, 120_000]);
});

test('a UPI app payment without an account is asked about, and counts in the balance once it has one', async () => {
  const t = await fromApp(50_000, Date.now() - HOUR);
  await db.write(() => t.update(x => { x.direction = 'credit'; }));
  const fresh = await fromApp(1_000, Date.now()); // its bank SMS may still come
  const cash = await typedIn(2_000, Date.now() - HOUR, null);
  const asked = async () => (await withoutAccount(db).fetch()).filter(isOverdue).map(x => x.id);
  expect(await asked()).toEqual([t.id]);
  expect([fresh.accountRef, cash.accountRef]).toEqual([null, null]);
  expect((await money()).balance).toBe(1_000_000);
  await assignAccount(t.id, acc.id, db);
  expect(acc.currentBalance).toBe(1_050_000);
  expect(await asked()).toEqual([]);
});

test('giving a payment its account keeps an Update balance made after it true; "none" stops the question and changes nothing', async () => {
  const t = await fromApp(50_000, day(3)), other = await fromApp(7_000, day(3) + HOUR, 'Ravi');
  await balanceSetTo(950_000, day(2));
  await assignAccount(t.id, acc.id, db);
  expect((await money()).balance).toBe(950_000);
  await assignAccount(other.id, null, db);
  expect((await money()).balance).toBe(950_000);
  expect(await withoutAccount(db).fetchCount()).toBe(0);
});

test('a payment from before the account was added is already inside its opening balance', async () => {
  const t = await fromApp(50_000, day(25));
  await assignAccount(t.id, acc.id, db);
  expect((await money()).balance).toBe(1_000_000);
});
