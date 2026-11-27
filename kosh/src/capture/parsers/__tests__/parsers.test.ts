import { parseBankOfBaroda } from '../bankOfBaroda';
import { parseKotak } from '../kotak';

const BOB_CREDIT = 'Dear BOB UPI User: Your account is credited with INR 6000.00 on 2026-08-02 08:22:01 PM by UPI Ref No 100000000002; AvlBal: Rs1234.56 - BOB';
const KOTAK_CREDIT = 'Received Rs.800.00 in your Kotak Bank AC X4321 from friend-1@ybl on 23-07-26.UPI Ref:100000000001.';

test('BOB credit parses amount, ref, direction, time-of-day timestamp', () => {
  const r = parseBankOfBaroda(BOB_CREDIT);
  expect(r).not.toBeNull();
  expect(r!.amount).toBe(600000);          // paise
  expect(r!.direction).toBe('credit');
  expect(r!.upiRefNo).toBe('100000000002');
  expect(r!.timestamp).toBe(new Date(2026, 7, 2, 20, 22, 1).getTime()); // 08:22:01 PM local
});

test('Kotak credit parses amount, own account tail, sender VPA, ref', () => {
  const r = parseKotak(KOTAK_CREDIT);
  expect(r).not.toBeNull();
  expect(r!.amount).toBe(80000);
  expect(r!.direction).toBe('credit');
  expect(r!.accountTail).toBe('4321');
  expect(r!.senderVpa).toBe('friend-1@ybl');
  expect(r!.upiRefNo).toBe('100000000001');
});

test('unrecognized text returns null', () => {
  expect(parseBankOfBaroda('some random text')).toBeNull();
  expect(parseKotak('OTP 123456 is your code')).toBeNull();
});

test('real DLT sender ids (seen on device) pass the allowlist and route to their bank parser', () => {
  const { isAllowedSmsSender } = require('../../allowlists');
  const { parseForSource } = require('../index');
  for (const s of ['JD-KOTAKD-S', 'AD-KOTAKB-S', 'JK-BOBSMS-S', 'JM-BOBTXN', 'VM-BOBSMS']) expect(isAllowedSmsSender(s)).toBe(true);
  expect(isAllowedSmsSender('JM-SWIGGY-S')).toBe(false);
  expect(parseForSource('JK-BOBSMS-S', BOB_CREDIT)).not.toBeNull();
  expect(parseForSource('AD-KOTAKB-S', KOTAK_CREDIT)).not.toBeNull();
});
