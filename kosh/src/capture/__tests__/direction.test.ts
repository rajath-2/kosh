import { makeTestDb } from '@/test/db';
import { guessFromMessage } from '@/format/currency';
import type Category from '@/db/models/Category';
import type Transaction from '@/db/models/Transaction';
import { CaptureService } from '../CaptureService';
import { directionFromText } from '../direction';

const BANK = 'com.snapwork.hdfc', GPAY = 'com.google.android.apps.nbu.paisa.user', T = Date.now() - 864e5;

test.each([
  ['Rs.120.00 Dr. from A/C •••• and Cr. to shop@okaxis. Ref:1', 'debit'],
  ['Rs 50.00 debited from A/C •••• and credited to q123@ybl UPI Ref:1', 'debit'],
  ['Acct •••• debited for Rs 240.00 on 28-Nov; zomato credited.', 'debit'],
  ['Rs 120 credited to Zomato from your account', 'debit'],
  ['Amount credited to Zomato, debited from your A/c', 'debit'],
  ['You paid ₹120.00 to Zomato', 'debit'], ['₹250 paid to Cafe: Tap to view', 'debit'], ['Sent Rs.50.00 from •••• to Ravi', 'debit'],
  ['Rs.50 transferred from A/c •••• to:UPI/1', 'debit'],
  ['Asha paid you ₹500.00: lunch', 'credit'], ['Asha sent you ₹500', 'credit'], ['Received Rs.93.00 from P SINGH in your a/c ••••', 'credit'],
  ['Your account is credited with INR 60.00', 'credit'], ['Rs.500 Credited to A/c •••• thru UPI/1 by someone', 'credit'], ['Rs 500 credited to your a/c, debited from Ravi', 'credit'],
  ['Rs 500 credited to account ending 12', 'credit'],
  ['Rs 250 debited on 1 Jan has been reversed and credited', null], ['Rs 250 refunded to your A/c', null], ['Rs 99 at Zepto', null], ['Rs 250 paid', null], ['Interest paid Rs.50 for Dec', null],
  ['Paid ₹120 to CAFE', 'debit'], ['Interest of Rs 50 paid to your a/c ••••', 'credit'],
])('%s -> %s', (text, want) => { expect(directionFromText(text)).toBe(want); });

test('the fill-in form starts on the right side', () => {
  expect(guessFromMessage('Asha paid you ₹500.00')).toEqual({ amount: '500.00', direction: 'credit' });
  expect(guessFromMessage('Rs 250 refunded to your A/c').direction).toBe('credit');
});

async function setup() {
  const db = await makeTestDb(), svc = new CaptureService(db);
  const rows = async () => (await db.get<Transaction>('transactions').query().fetch()).map(t => [t.direction, t.amount, t.merchantRaw]);
  const read = async (src: string, text: string, at: number, direction: 'debit' | 'credit', merchantRaw = 'Zomato') => { const r = await svc.ingest('notification', src, text, at); if (r) await svc.updateUnparsed(r.id, { amount: 12000, merchantRaw, direction }, true); };
  return { db, svc, rows, read };
}

test.each([['GPay first', 0, 5000], ['bank first', 5000, 0]])('%s: one payment with alerts from both apps is one debit, even when the model calls the bank\'s a credit', async (_n, gpayAt, bankAt) => {
  const { svc, rows, read } = await setup();
  const gpay = () => read(GPAY, 'You paid ₹120.00 to Zomato', T + gpayAt, 'debit');
  const bank = () => read(BANK, 'Rs 120.00 debited from A/C XX1234 and credited to Zomato. Ref 1', T + bankAt, 'credit');
  for (const f of gpayAt < bankAt ? [gpay, bank] : [bank, gpay]) await f();
  expect(await rows()).toEqual([['debit', 12000, 'Zomato']]);
  await svc.ingest('notification', BANK, 'Rs 99.00 debited from A/C XX1234 and credited to Zepto. Ref 2', T + 36e5); // read by the learned shape
  expect((await rows())[1]).toEqual(['debit', 9900, 'Zepto']);
});

test('a shape learned wrongly before, and the entries it made, are put right; real money in is left alone', async () => {
  const { db, svc, rows, read } = await setup();
  const received = (await db.get<Category>('categories').query().fetch()).find(c => c.systemKey === 'money_received')!.id;
  await read(GPAY, 'You paid ₹120.00 to Zomato', T, 'debit');
  const old = (rawCaptureText: string, merchantRaw: string, amount: number, at: number, sourcePackage = BANK) => db.write(() => db.get<Transaction>('transactions').create(t => {
    Object.assign(t, { rawCaptureText, captureChannel: 'notification', sourcePackage, amount, direction: 'credit', merchantRaw, categoryId: received, status: 'categorized', occurredAt: new Date(at) });
  }));
  await old('Rs 120.00 debited from A/C •••• and credited to Zomato. Ref 1', 'Zomato', 12000, T + 5000);
  await old('Rs 75.00 debited from A/C •••• and credited to Dunzo. Ref 3', 'Dunzo', 7500, T + 72e5);
  await old('Asha paid you ₹500.00: lunch', 'Asha', 50000, T, GPAY);
  expect(await svc.fixDirections()).toBe(2);
  expect((await rows()).sort()).toEqual([['credit', 50000, 'Asha'], ['debit', 12000, 'Zomato'], ['debit', 7500, 'Dunzo']]);
  expect(await svc.fixDirections()).toBe(0);
});
