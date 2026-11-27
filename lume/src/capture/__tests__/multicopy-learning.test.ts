import { makeTestDb } from '@/test/db';
import { CaptureService } from '../CaptureService';
import Transaction from '@/db/models/Transaction';
import { deriveTemplate, applyTemplate, sourceKey } from '../learnedTemplates';

const T = new Date(2026, 10, 27, 10, 15).getTime();
const all = async (db: any) => db.get('transactions').query().fetch() as Promise<Transaction[]>;

test('one payment seen by a UPI app, the bank app and SMS is one row; re-posts dropped; a 2nd payment from the same app is a new row', async () => {
  const db = await makeTestDb();
  const svc = new CaptureService(db);
  const SMS = 'Sent Rs.120.00 from XXXXXX4321 to CAFE DEMO on 27/11/2026. UPI ref no. 633112345678. Not you? Tap https://kotk.in/KOTAKD/x to report -Kotak';
  const gpay = (await svc.ingest('sms', 'JD-KOTAKD-S', SMS, T))!;
  expect(gpay.amount).toBe(12000);
  // Unparsed notifications become placeholders; fill them like the model would and they merge.
  const appA = (await svc.ingest('notification', 'com.google.android.apps.nbu.paisa.user', 'Paid ₹120 to CAFE DEMO', T + 1000))!;
  expect(await svc.updateUnparsed(appA.id, { amount: 12000, merchantRaw: 'CAFE DEMO', direction: 'debit' }, true)).toBe(gpay.id);
  const appB = (await svc.ingest('notification', 'com.kotak811mobilebankingapp.instantsavingsupiscanandpayrecharge', 'Rs 120.00 debited to CAFE DEMO', T + 2000))!;
  expect(await svc.updateUnparsed(appB.id, { amount: 12000, merchantRaw: 'CAFE DEMO', direction: 'debit' }, true)).toBe(gpay.id);
  expect(await all(db)).toHaveLength(1);
  const row = await db.get<Transaction>('transactions').find(gpay.id);
  expect(row.captureSources!.split('\n')).toHaveLength(3);

  // Third copy is only hashed; its re-post (now parsed by the learned template) is still recognised.
  expect(await svc.ingest('notification', 'com.kotak811mobilebankingapp.instantsavingsupiscanandpayrecharge', 'Rs 120.00 debited to CAFE DEMO', T + 60_000)).toBeNull();
  expect(await all(db)).toHaveLength(1);

  // A genuinely second ₹120 payment at the same shop, from the same bank, minutes later: a new row.
  const SMS2 = SMS.replace('633112345678', '633112349999');
  expect(await svc.ingest('sms', 'VM-KOTAKD', SMS2, T + 120_000)).not.toBeNull();
  expect(await all(db)).toHaveLength(2);
});

test('a filled unknown message teaches its shape: open placeholders fill, the next one parses without the model', async () => {
  const db = await makeTestDb();
  const svc = new CaptureService(db);
  const msg = (amt: string, m: string, bal: string) => `Spent Rs.${amt} On HDFC Bank Card 1234 At ${m} On 2026-11-27:10:15:00 Bal Rs.${bal} Not You? Call 18002586161`;
  const a = (await svc.ingest('sms', 'AD-HDFCBK-S', msg('450.00', 'ZOMATO', '1,234.00'), T))!;
  const b = (await svc.ingest('sms', 'VM-HDFCBK', msg('2,100.50', 'AMAZON PAY INDIA', '99.10'), T + 3600_000))!;
  expect(a.merchantRaw).toBe('[unparsed]');
  expect(b.merchantRaw).toBe('[unparsed]');

  // The model (or the user) fills one; the model's casing differs from the SMS.
  await svc.updateUnparsed(a.id, { amount: 45000, merchantRaw: 'Zomato', direction: 'debit' }, true);
  const bb = await db.get<Transaction>('transactions').find(b.id);
  expect([bb.amount, bb.merchantRaw, bb.direction]).toEqual([210050, 'AMAZON PAY INDIA', 'debit']);

  const c = (await svc.ingest('sms', 'JM-HDFCBK-S', msg('75.00', 'BLINKIT', '10.00'), T + 7200_000))!;
  expect([c.amount, c.merchantRaw]).toEqual([7500, 'BLINKIT']);
  expect(await db.get('capture_templates').query().fetchCount()).toBe(1);
});

test('nothing is learned when the filled amount or merchant is not in the text (model made it up)', () => {
  const text = 'Rs.450.00 spent at ZOMATO on card 1234';
  expect(deriveTemplate(text, 46000, 'ZOMATO')).toBeNull();
  expect(deriveTemplate(text, 45000, 'Swiggy')).toBeNull();
  const t = deriveTemplate(text, 45000, 'ZOMATO')!;
  expect(applyTemplate(t, 'Rs.1,200.00 spent at CAFE COFFEE DAY on card 9876')).toEqual({ amount: 120000, merchantRaw: 'CAFE COFFEE DAY' });
  expect(applyTemplate(t, 'Your card 1234 was blocked')).toBeNull();
});

test('SMS source key drops the DLT route; notifications key by package', () => {
  expect(sourceKey('sms', 'JD-KOTAKD-S')).toBe('KOTAKD');
  expect(sourceKey('sms', 'VM-KOTAKD')).toBe('KOTAKD');
  expect(sourceKey('notification', 'com.phonepe.app')).toBe('com.phonepe.app');
});
