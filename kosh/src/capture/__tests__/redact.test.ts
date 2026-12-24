import { redact } from '../redact';
import { makeTestDb } from '@/test/db';
import { CaptureService } from '../CaptureService';
import { handleSms } from '../SMSListener';
import { handleNotification } from '../NotificationListener';
import { createOwnAccount } from '@/accounts/OwnAccountService';

test('account/card numbers and balances are cut; the transaction stays', () => {
  const k = redact('Rs.450.00 spent via Kotak DEBIT Card XX1234 at WWW AMAZON IN on 26/11/2026. Avl bal Rs.10,532.89 Not you?Tap https://kotak.bank.in/KBANKT/Fraud');
  expect(k).not.toMatch(/1234|10,532/);
  expect(k).toMatch(/Rs\.450\.00 .*WWW AMAZON IN on 26\/11\/2026/);
  const b = redact('Rs.500 Credited to A/c ...5678 thru UPI/100000000002 by someone_okhdf. Total Bal:Rs.900.00CR. Avlbl Amt:Rs.900.00(26-11-2026 14:05:09) - Bank of Baroda');
  expect(b).not.toMatch(/5678|900\.00/);
  expect(b).toMatch(/Rs\.500 Credited .*UPI\/100000000002 by someone_okhdf/);
  expect(redact('Sent Rs.120.00 from XXXXXX4321 to CAFE DEMO on 27/11/2026. UPI ref no. 633112345678.')).toBe('Sent Rs.120.00 from •••• to CAFE DEMO on 27/11/2026. UPI ref no. 633112345678.');
  expect(redact('Received Rs.800.00 in your Kotak Bank AC 4321 from A R on 27-11-26.UPI Ref:100000000001')).not.toMatch(/4321/);
});

test('stored capture text carries no account digits or balance, yet the row is attributed to your account', async () => {
  const db = await makeTestDb();
  const acc = await createOwnAccount({ label: 'Kotak', type: 'bank', accountTail: '4321', linkedSourceSmsSender: 'KOTAK' }, db);
  const t = (await new CaptureService(db).ingest('sms', 'JD-KOTAKD-S', 'Sent Rs.120.00 from XXXXXX4321 to CAFE DEMO on 27/11/2026. UPI ref no. 633112345678. Avl bal Rs.5,000.00', Date.now()))!;
  expect(t.rawCaptureText).not.toMatch(/4321|5,000/);
  expect([t.amount, t.merchantRaw, t.accountRef]).toEqual([12000, 'CAFE DEMO', acc.id]);
});

test('personal SMS (a friend asking for money) and non-finance apps like WhatsApp are never read', async () => {
  const svc = { ingest: jest.fn(), isLinkedSender: async () => false } as any;
  await handleSms({ originatingAddress: '+919812345678', body: 'pls send 100rs', timestamp: 1 }, svc);
  await handleSms({ originatingAddress: 'JD-SWIGGY-S', body: 'Rs.100 paid', timestamp: 1 }, svc);
  expect(svc.ingest).not.toHaveBeenCalled();
});
