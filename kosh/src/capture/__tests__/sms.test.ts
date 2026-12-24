import { makeTestDb } from '@/test/db';
import { CaptureService } from '../CaptureService';
import { handleSms } from '../SMSListener';

const BODY = 'Received Rs.800.00 in your Kotak Bank AC X4321 from friend-1@ybl on 23-07-26.UPI Ref:100000000001.';
const T = new Date(2026, 6, 23).getTime();

test('allowed DLT-prefixed sender is ingested with the message timestamp as sms', async () => {
  const db = await makeTestDb();
  await handleSms({ originatingAddress: 'AD-KOTAKB-S', body: BODY, timestamp: T }, new CaptureService(db));
  const rows = await db.get<any>('transactions').query().fetch();
  expect(rows).toHaveLength(1);
  expect(rows[0].amount).toBe(80000);
  expect(rows[0].occurredAt.getTime()).toBe(T);
  expect(rows[0].captureChannel).toBe('sms');
});

test('unknown sender, noise, empty body and malformed payload are dropped', async () => {
  const db = await makeTestDb();
  const svc = new CaptureService(db);
  await handleSms({ originatingAddress: 'VM-SHOPPY', body: BODY, timestamp: T }, svc);
  await handleSms({ originatingAddress: 'AD-KOTAKB-S', body: 'Your OTP is 123456', timestamp: T }, svc);
  await handleSms({ originatingAddress: 'AD-KOTAKB-S', body: '', timestamp: T }, svc);
  await handleSms(undefined, svc);
  expect(await db.get('transactions').query().fetchCount()).toBe(0);
});

test('SMS reading switched off: bank SMS are not read or stored', async () => {
  const { setSmsCaptureOn } = require('../captureSettings');
  const svc = { ingest: jest.fn() } as any;
  await setSmsCaptureOn(false);
  await handleSms({ originatingAddress: 'AD-KOTAKB-S', body: BODY, timestamp: T }, svc);
  expect(svc.ingest).not.toHaveBeenCalled();
  await setSmsCaptureOn(true);
  await handleSms({ originatingAddress: 'AD-KOTAKB-S', body: BODY, timestamp: T }, svc);
  expect(svc.ingest).toHaveBeenCalledTimes(1);
});

test("a bank Kosh doesn't know is read once the user links its sender; lookalikes and phone numbers never are", async () => {
  const { createOwnAccount } = require('@/accounts/OwnAccountService');
  const db = await makeTestDb();
  const svc = new CaptureService(db);
  const send = (originatingAddress: string) => handleSms({ originatingAddress, body: `Rs 50.00 debited from A/c XX4321 to ${originatingAddress}`, timestamp: T }, svc);
  await send('AD-ABCBNK-S');
  expect(await db.get('transactions').query().fetchCount()).toBe(0);
  const acc = await createOwnAccount({ label: 'ABCBNK 4321', accountTail: '4321', type: 'bank', linkedSourceSmsSender: 'ABCBNK' }, db);
  await createOwnAccount({ label: 'Bad', type: 'bank', linkedSourceSmsSender: '+919800000000' }, db);
  await send('AD-ABCBNK-S');
  await send('XABCBNKX');
  await send('+919800000000');
  const rows = await db.get<any>('transactions').query().fetch();
  expect(rows.map(r => [r.sourcePackage, r.accountRef])).toEqual([['AD-ABCBNK-S', acc.id]]);
});
