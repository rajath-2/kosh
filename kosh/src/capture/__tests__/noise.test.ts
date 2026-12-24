import { isNoise, isNotificationNoise, handleNotification } from '../NotificationListener';
import { captureService } from '../CaptureService';

// Stubbed so the listener test never touches the db.
jest.mock('../CaptureService', () => ({ captureService: { ingest: jest.fn() } }));

test('drops OTP/promo/bill-due', () => {
  expect(isNoise('Your OTP is 123456')).toBe(true);
  expect(isNoise('Flat 20% off this weekend only!')).toBe(true);
  expect(isNoise('Your bill is due on Aug 10')).toBe(true);
  expect(isNoise('Debited Rs.450.00 via UPI at ZOMATO/NEWDELHI')).toBe(false);
});

test('bank service messages without an amount, and declined/failed txns, are noise', () => {
  expect(isNoise('Your request for limit modification on your Kotak Debit Card XX1234 has been processed on 01-APR-26.')).toBe(true);
  expect(isNoise('Txn of Rs.250.00 on Kotak Card XX1234 declined as international ECOM limit is disabled')).toBe(true);
  expect(isNoise('Txn at SHOP via Kotak Bank DEBIT Card XX1234 on 01/04/2026 failed due to insufficient balance')).toBe(true);
  // a reversal credit mentioning an "unsuccessful" txn is real money
  expect(isNoise('Dear Customer, Rs. 500.00 is credited to your Kotak Bank A/C no. XXXXXX1234 for your recent unsuccessful ATM txn')).toBe(false);
  expect(isNoise('₹50 paid to Chai Point')).toBe(false);
});

test('real money movement with promo/bill words is kept, both directions', () => {
  expect(isNoise('UPI AutoPay: Rs 499 debited from A/c XX12 for Netflix')).toBe(false);
  expect(isNoise('Rs 50 cashback credited to your account')).toBe(false);
  expect(isNoise('Your statement is ready. Total due Rs 5,000')).toBe(true);
  expect(isNoise('OTP 1234 for Rs 499 to be debited')).toBe(true); // OTPs never are a completed payment
});

test('debits worded without the classic verbs are kept; bill-due and offers stay noise', () => {
  expect(isNoise('AutoPay of Rs 499 deducted from your account')).toBe(false);
  expect(isNoise('auto-debit of Rs 199 executed')).toBe(false);
  expect(isNoise('Rs 250 charged to your card (statement will reflect)')).toBe(false);
  expect(isNoise('Total due Rs 5,000, pay by 10 Aug')).toBe(true);
  // accepted trade-off: debit\w* also matches "debit card"
  expect(isNoise('Your debit card statement is ready, due Rs 5,000')).toBe(false);
  expect(isNoise('Get 10% cashback offer on your next order')).toBe(true);
});

test('loan and credit ads are noise even when they mention money moving; real loan EMIs are kept', () => {
  expect(isNoise('Get a personal loan of up to ₹5,00,000. Apply now')).toBe(true);
  expect(isNoise('You are pre-approved for ₹2,00,000. Money credited in minutes')).toBe(true);
  expect(isNoise('Instant loan up to Rs 1 lakh, credited to your bank account')).toBe(true);
  expect(isNoise('You are eligible for a loan of ₹50,000')).toBe(true);
  expect(isNoise('Rs 5,000 debited from A/c XX12 towards loan EMI')).toBe(false);
  expect(isNoise('₹250 paid to Upton Cafe')).toBe(false);
});

test('handleNotification unwraps v5 payload, filters by allowlist + noise, calls ingest', async () => {
  const ingestMock = captureService.ingest as jest.Mock;
  ingestMock.mockResolvedValue(undefined);

  // allowed package, real transaction text, time as string (Gson serializes longs as strings)
  const payload = { notification: JSON.stringify({ app: 'com.phonepe.app', text: 'Debited Rs.450.00 via UPI at ZOMATO', time: '1720000000000' }) };
  await handleNotification(payload);
  expect(ingestMock).toHaveBeenCalledWith('notification', 'com.phonepe.app', 'Debited Rs.450.00 via UPI at ZOMATO', 1720000000000);

  // disallowed package → no ingest
  ingestMock.mockClear();
  await handleNotification({ notification: JSON.stringify({ app: 'com.random.app', text: 'Debited Rs.100', time: '123' }) });
  expect(ingestMock).not.toHaveBeenCalled();
  // messaging apps are strictly off limits, even when a message looks like a payment
  for (const app of ['com.whatsapp', 'com.whatsapp.w4b', 'org.telegram.messenger', 'com.google.android.apps.messaging', 'com.google.android.gm']) {
    await handleNotification({ notification: JSON.stringify({ app, text: 'Sent Rs.100 to you', time: '123' }) });
  }
  expect(ingestMock).not.toHaveBeenCalled();

  // allowed package but noise → no ingest
  ingestMock.mockClear();
  await handleNotification({ notification: JSON.stringify({ app: 'com.phonepe.app', text: 'Your OTP is 123456', time: '123' }) });
  expect(ingestMock).not.toHaveBeenCalled();
});
test('notification reading switched off: nothing from any app is read or stored', async () => {
  const { setNotificationCaptureOn } = require('../captureSettings');
  const ingestMock = captureService.ingest as jest.Mock;
  ingestMock.mockClear();
  await setNotificationCaptureOn(false);
  await handleNotification({ notification: JSON.stringify({ app: 'com.phonepe.app', text: 'Debited Rs.450.00 via UPI at ZOMATO', time: '1' }) });
  expect(ingestMock).not.toHaveBeenCalled();
  await setNotificationCaptureOn(true);
  await handleNotification({ notification: JSON.stringify({ app: 'com.phonepe.app', text: 'Debited Rs.450.00 via UPI at ZOMATO', time: '1' }) });
  expect(ingestMock).toHaveBeenCalledTimes(1);
});

test('notification gate: amount-only ads and rewards are noise, real UPI payments are kept', () => {
  expect(isNotificationNoise('Recharge your ₹239 plan and stay connected')).toBe(true);
  expect(isNotificationNoise('Get ₹100 when your friend makes their first payment')).toBe(true);
  expect(isNotificationNoise('You won a scratch card! Paid ₹200 to unlock ₹50')).toBe(true);
  expect(isNotificationNoise('Invite friends and earn ₹201 when they pay')).toBe(true);
  expect(isNotificationNoise('₹250 paid to Upton Cafe')).toBe(false);
  expect(isNotificationNoise('Asha sent you ₹500')).toBe(false);
  expect(isNotificationNoise('Payment of ₹120 to Chai Point successful')).toBe(false);
  expect(isNotificationNoise('₹1,000 received from Ravi')).toBe(false);
});

test('notification title is read: GPay-style amount in the title, "tap to view" in the text', async () => {
  const ingestMock = captureService.ingest as jest.Mock;
  ingestMock.mockClear();
  const app = 'com.google.android.apps.nbu.paisa.user';
  await handleNotification({ notification: JSON.stringify({ app, title: '₹250 paid to Upton Cafe', text: 'Tap to view details', time: '5' }) });
  expect(ingestMock).toHaveBeenCalledWith('notification', app, '₹250 paid to Upton Cafe: Tap to view details', 5);
  // big text wins over the truncated text; a title the body already repeats is not doubled
  ingestMock.mockClear();
  await handleNotification({ notification: JSON.stringify({ app, title: 'Asha', text: 'Asha sent you ₹5…', bigText: 'Asha sent you ₹500', time: '6' }) });
  expect(ingestMock).toHaveBeenCalledWith('notification', app, 'Asha sent you ₹500', 6);
});
