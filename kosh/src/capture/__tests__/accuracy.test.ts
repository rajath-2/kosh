import notifee from 'react-native-notify-kit';
import { makeTestDb } from '@/test/db';
import { createOwnAccount } from '@/accounts/OwnAccountService';
import type Category from '@/db/models/Category';
import type Contact from '@/db/models/Contact';
import type Transaction from '@/db/models/Transaction';
import { CaptureService } from '../CaptureService';
import { isNoise } from '../NotificationListener';

const T = new Date(2026, 6, 23, 14, 0).getTime();
const MIN = 60_000;
const GPAY = 'com.google.android.apps.nbu.paisa.user', BANK_APP = 'com.bank.app';
const sent = (to: string, ref: string, amt = '50.00', acc = 'X4321') => `Sent Rs.${amt} from Kotak Bank AC ${acc} to ${to} on 23-07-26.UPI Ref ${ref}.`;
const recv = (from: string, ref: string, amt = '800.00', acc = 'X4321') => `Received Rs.${amt} in your Kotak Bank AC ${acc} from ${from} on 23-07-26.UPI Ref:${ref}.`;

async function setup() {
  const db = await makeTestDb();
  const svc = new CaptureService(db);
  const cats = await db.get<Category>('categories').query().fetch();
  const cat = (k: string) => cats.find(c => c.systemKey === k || c.name === k)!.id;
  const rows = () => db.get<Transaction>('transactions').query().fetch();
  // An app message Kosh can't parse, filled in the way the user would.
  const app = async (merchantRaw: string, amount: number, at = T, source = GPAY, direction: 'debit' | 'credit' = 'debit') => {
    const row = await svc.ingest('notification', source, `note ${merchantRaw} ${amount} ${at}`, at);
    return svc.updateUnparsed(row!.id, { amount, merchantRaw, direction }, false, false);
  };
  return { db, svc, cat, rows, app };
}
beforeEach(() => jest.clearAllMocks());

test('one payment, named by the app and by a UPI ID in the SMS, is one row', async () => {
  const { svc, rows, app } = await setup();
  await app('Ravi Stores', 5000);
  expect(await svc.ingest('sms', 'KOTAKB', sent('q123456@ybl', '100000000001'), T + MIN)).toBeNull();
  const [row, ...rest] = await rows();
  expect(rest).toHaveLength(0);
  expect([row.merchantRaw, row.upiRefNo]).toEqual(['Ravi Stores', '100000000001']);
});

test('two payments of the same amount to different people stay two rows, in either arrival order', async () => {
  const { svc, rows, app } = await setup();
  await app('Ravi Stores', 5000);
  await app('Chai Point', 5000, T + MIN);
  await svc.ingest('sms', 'KOTAKB', sent('q1@ybl', '100000000001'), T + MIN);
  await svc.ingest('sms', 'KOTAKB', sent('q2@ybl', '100000000002'), T + 2 * MIN);
  expect(await rows()).toHaveLength(2);
  const b = await setup();
  await b.svc.ingest('sms', 'KOTAKB', sent('q1@ybl', '100000000001'), T);
  await b.svc.ingest('sms', 'KOTAKB', sent('q2@ybl', '100000000002'), T + MIN);
  expect(await b.rows()).toHaveLength(2);
});

test('two different display names are never merged', async () => {
  const { svc, rows, app } = await setup();
  await app('Ravi Stores', 5000);
  await svc.ingest('sms', 'KOTAKB', sent('ANITA K', '100000000001'), T + MIN);
  expect(await rows()).toHaveLength(2);
});

test('a second SMS with the same UPI ref much later is the same payment; a different ref is not', async () => {
  const { svc, rows } = await setup();
  await svc.ingest('sms', 'KOTAKB', sent('q1@ybl', '100000000001'), T);
  expect(await svc.ingest('sms', 'KOTAKD', `${sent('q1@ybl', '100000000001')} Thank you`, T + 60 * MIN)).toBeNull();
  expect(await rows()).toHaveLength(1);
  await svc.ingest('sms', 'KOTAKB', sent('q1@ybl', '100000000002'), T + 61 * MIN);
  expect(await rows()).toHaveLength(2);
});

test('notification then two SMS: the merged row keeps the ref, so the second SMS finds it', async () => {
  const { svc, rows, app } = await setup();
  await app('q1@ybl', 5000);
  await svc.ingest('sms', 'KOTAKB', sent('q1@ybl', '100000000001'), T + MIN);
  await svc.ingest('sms', 'KOTAKB', `${sent('q1@ybl', '100000000001')} Thank you`, T + 2 * MIN);
  expect(await rows()).toHaveLength(1);
});

test('a nameless copy that came first takes the name of the later one', async () => {
  const { svc, rows, app } = await setup();
  await svc.ingest('sms', 'BOBSMS', 'Dear BOB UPI User: Your account is credited with INR 60.00 on 2026-07-23 02:00:00 PM by UPI Ref No 100000000002; AvlBal: Rs1234.56 - BOB', T);
  await app('friend@ybl', 6000, T + MIN, BANK_APP, 'credit');
  const all = await rows();
  expect(all.map(r => r.merchantRaw)).toEqual(['friend@ybl']);
});

test('a merchant categorized once is filed by itself next time, with no prompt and no model', async () => {
  const { svc, rows, cat } = await setup();
  const a = (await svc.ingest('sms', 'KOTAKB', sent('zomato@hdfcbank', '100000000001'), T))!;
  expect(notifee.displayNotification).toHaveBeenCalledTimes(1);
  await svc.applyCategory(a.id, cat('Food'), 'app');
  const b = (await svc.ingest('sms', 'KOTAKB', sent('zomato@hdfcbank', '100000000002', '75.00'), T + 60 * MIN))!;
  const row = (await rows()).find(r => r.id === b.id)!;
  expect([row.status, row.categoryId]).toEqual(['categorized', cat('Food')]);
  expect(notifee.displayNotification).toHaveBeenCalledTimes(1);
});

test('categorizing one payment files the others to that merchant still in review', async () => {
  const { svc, rows, cat } = await setup();
  const a = (await svc.ingest('sms', 'KOTAKB', sent('zomato@hdfcbank', '100000000001'), T))!;
  await svc.ingest('sms', 'KOTAKB', sent('zomato@hdfcbank', '100000000002', '75.00'), T + 60 * MIN);
  await svc.ingest('sms', 'KOTAKB', sent('other@ybl', '100000000003', '20.00'), T + 61 * MIN);
  await svc.applyCategory(a.id, cat('Food'), 'app');
  expect((await rows()).filter(r => r.status === 'needs_review').map(r => r.merchantRaw)).toEqual(['other@ybl']);
});

test("a contact's own category is used, for captured and for filled-in payments", async () => {
  const { db, svc, rows, cat, app } = await setup();
  await db.write(() => db.get<Contact>('contacts').create(c => {
    Object.assign(c, { label: 'Landlord', vpaOrAccountRef: 'rent@ybl', defaultCategoryId: cat('Bills'), usedForMoneySent: true, usedForBillSplit: false, isFamily: false });
  }));
  await svc.ingest('sms', 'KOTAKB', sent('rent@ybl', '100000000001'), T);
  await app('rent@ybl', 9900, T + 60 * MIN);
  expect((await rows()).map(r => [r.categoryId, r.status, !!r.counterpartyContactId])).toEqual([[cat('Bills'), 'categorized', true], [cat('Bills'), 'categorized', true]]);
});

test('two accounts at one bank: the number in the message decides', async () => {
  const { db, svc, rows } = await setup();
  const mk = (accountTail: string) => createOwnAccount({ label: `K ${accountTail}`, accountTail, type: 'bank', openingBalance: 0, linkedSourceSmsSender: 'KOTAK' }, db);
  const a = await mk('4321'), b = await mk('8765');
  await svc.ingest('sms', 'KOTAKB', sent('q1@ybl', '100000000001', '50.00', 'X8765'), T);
  await svc.ingest('sms', 'KOTAKB', recv('q1@ybl', '100000000002', '70.00', 'X4321'), T + 60 * MIN);
  expect((await rows()).map(r => r.accountRef)).toEqual([b.id, a.id]);
});

test('a refund goes back to the category it was spent in; with no matching purchase it is Money Received', async () => {
  const { svc, rows, cat } = await setup();
  const buy = (await svc.ingest('sms', 'KOTAKB', sent('shop@ybl', '100000000001', '500.00'), T))!;
  await svc.applyCategory(buy.id, cat('Shopping'), 'app');
  await svc.ingest('sms', 'KOTAKB', `${recv('shop@ybl', '100000000002', '200.00')} Refund`, T + 60 * MIN);
  await svc.ingest('sms', 'KOTAKB', `${recv('stranger@ybl', '100000000003', '90.00')} Refund`, T + 120 * MIN);
  const refunds = (await rows()).filter(r => r.direction === 'credit');
  expect(refunds.map(r => [r.categoryId, !!r.isRefund])).toEqual([[cat('Shopping'), true], [cat('money_received'), false]]);
});

test('real payments are kept despite safety footers, refunds of failed payments and T&C wording', () => {
  expect(isNoise('Rs 500 debited from A/c XX12 to SHOP. Never share OTP with anyone')).toBe(false);
  expect(isNoise("Rs 500 debited from A/c XX12. Don't share your OTP or PIN")).toBe(false);
  expect(isNoise('Rs 250 refunded to your A/c XX12 for failed transaction')).toBe(false);
  expect(isNoise('Rs 100 cashback credited to A/c XX12. T&C apply')).toBe(false);
  expect(isNoise('123456 is the OTP for your payment of Rs 500. Do not share it with anyone')).toBe(true);
  expect(isNoise('Payment of Rs 500 failed. Any amount debited will be credited back in 3 days')).toBe(true);
});

test('filing money that came in never decides where paying that merchant goes', async () => {
  const { db, svc, rows, cat } = await setup();
  const back = (await svc.ingest('sms', 'KOTAKB', recv('shop@ybl', '100000000001', '200.00'), T))!;
  await svc.applyCategory(back.id, cat('money_received'), 'app');
  expect(await db.get('category_merchant_map').query().fetchCount()).toBe(0);
  const pay = (await svc.ingest('sms', 'KOTAKB', sent('shop@ybl', '100000000002'), T + 60 * MIN))!;
  expect((await rows()).find(r => r.id === pay.id)!.status).toBe('needs_review');
});

test('a UPI ID that spells another name is only merged when the alerts came together', async () => {
  const far = await setup();
  await far.app('Ravi Stores', 5000);
  await far.svc.ingest('sms', 'KOTAKB', sent('zomato@hdfcbank', '100000000001'), T + 3 * MIN);
  expect(await far.rows()).toHaveLength(2);
  const near = await setup();
  await near.app('Ravi Stores', 5000);
  await near.svc.ingest('sms', 'KOTAKB', sent('coolguy99@ybl', '100000000001'), T + MIN / 2);
  expect(await near.rows()).toHaveLength(1);
});

test('a UPI ID already seen with one shop is not merged into another shop minutes away', async () => {
  const { svc, rows, app } = await setup();
  await app('Ravi Stores', 5000);
  await svc.ingest('sms', 'KOTAKB', sent('q123456@ybl', '100000000001'), T + MIN);
  await app('Chai Point', 5000, T + 60 * MIN);
  await svc.ingest('sms', 'KOTAKB', sent('q123456@ybl', '100000000002'), T + 63 * MIN);
  expect((await rows()).map(r => r.merchantRaw).sort()).toEqual(['Chai Point', 'Ravi Stores', 'q123456@ybl']);
});

test('an unproven merge can be split back into the two payments, each with its own details', async () => {
  const { db, svc, rows, app } = await setup();
  const acc = await createOwnAccount({ label: 'K', accountTail: '4321', type: 'bank', openingBalance: 100000, linkedSourceSmsSender: 'KOTAK' }, db);
  const id = await app('Ravi Stores', 5000);
  await svc.ingest('sms', 'KOTAKB', sent('q123456@ybl', '100000000001'), T + MIN);
  expect(await svc.splitMerged(id)).toBe(true);
  const all = await rows();
  expect(all.map(r => [r.merchantRaw, r.upiRefNo, r.accountRef, r.secondaryCaptureText])).toEqual([
    ['Ravi Stores', null, null, null], ['q123456@ybl', '100000000001', acc.id, null]]);
  expect((await db.get<any>('own_accounts').find(acc.id)).currentBalance).toBe(95000);
  expect(await svc.splitMerged(id)).toBe(false);
  // the message behind the split-off row is still known: a later copy joins it
  expect(await svc.ingest('sms', 'KOTAKD', `${sent('q123456@ybl', '100000000001')} Thank you`, T + 30 * MIN)).toBeNull();
  expect(await rows()).toHaveLength(2);
});

test('a merge proven by its UPI ref offers no split', async () => {
  const { svc, rows } = await setup();
  await svc.ingest('sms', 'KOTAKB', sent('q1@ybl', '100000000001'), T);
  await svc.ingest('sms', 'KOTAKD', `${sent('q1@ybl', '100000000001')} Thank you`, T + MIN);
  expect((await rows()).map(r => r.mergedGuess ?? null)).toEqual([null]);
});
