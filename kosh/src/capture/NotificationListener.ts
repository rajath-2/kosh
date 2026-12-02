import RNAndroidNotificationListener, {
  RNAndroidNotificationListenerHeadlessJsName,
  RNAndroidNotificationListenerPermissionStatus,
} from 'react-native-android-notification-listener';
import { ALLOWED_NOTIFICATION_PACKAGES } from './allowlists';
import { captureService } from './CaptureService';
import { isNotificationCaptureOn } from './captureSettings';

// v5 delivers { notification } where notification is a JSON string
// ({ time, app, title, text, ... }). Some versions deliver an object — handle both.
function parseNotification(notification: unknown): { app?: string; text?: string; time?: number } {
  let obj: Record<string, unknown> = {};
  if (typeof notification === 'string') {
    try { obj = JSON.parse(notification) ?? {}; } catch { return {}; }
  } else if (notification && typeof notification === 'object') {
    obj = notification as Record<string, unknown>;
  } else {
    return {};
  }
  return {
    app: typeof obj.app === 'string' ? obj.app : undefined,
    text: typeof obj.text === 'string' ? obj.text : undefined,
    time: typeof obj.time === 'string' || typeof obj.time === 'number' ? Number(obj.time) : undefined,
  };
}

// Registered as the headless task (index.headless.ts)
export async function handleNotification(data: unknown): Promise<void> {
  // Switched off in Settings: don't look at it at all. Unreadable setting fails closed (SMS still captures).
  if (!(await isNotificationCaptureOn().catch(() => false))) return;
  // v5 native task delivers { notification: "<json string>" } — unwrap first
  const notification = data && typeof data === 'object'
    ? (data as { notification?: unknown }).notification
    : data;
  const parsed = parseNotification(notification);
  const packageName = parsed.app;
  if (!packageName || !ALLOWED_NOTIFICATION_PACKAGES.includes(packageName)) return;
  const text = parsed.text ?? '';
  if (!text || isNoise(text)) return;
  try { await captureService.ingest('notification', packageName, text, parsed.time ?? Date.now()); }
  catch (e) { console.error('notification ingest failed', e); } // log and return: rethrowing leaves the native headless task unfinished (wake lock held)
}

// Noise: OTPs, promotions, bill-due reminders — drop before storage (plan §3.1).
// Promo/bill-due words don't make a real money movement noise ("UPI AutoPay … debited Rs 499"); OTPs always are.
// A bare "Rs <n>" doesn't exempt: bill-due reminders and offers carry amounts too.
const MONEY_MOVED = /\b(debit\w*|credited|deducted|charged|transferred|auto-?debit|withdrawn|spent|paid|sent|received)\b/i;
export function isNoise(text: string): boolean {
  const OTP = /\b(otp|one[\s-]?time password)\b/i;
  const PROMO = /\b(offer|discount|cashback)\b|%/i;
  const BILL_DUE = /\b(due|autopay|statement)\b/i;
  // Bank service SMS (PIN reset, KYC, "thanks for using the app") carry no amount; declined/failed txns moved no money.
  const NO_AMOUNT = !/(rs\.?|inr|₹)\s*:?\s*\d/i.test(text);
  const NOT_DONE = /\b(declined|failed)\b/i;
  // Ads (e.g. a UPI app's loan offer) can carry "credited"/"₹" too; real txn alerts never say these, so they are noise outright.
  const AD = /\b(pre-?approved|apply|eligible|up ?to|instant(ly)? (loan|credit|cash)|get (a |an |your )?(personal |instant )?loan|loan (offer|of|up))\b/i;
  return OTP.test(text) || NO_AMOUNT || NOT_DONE.test(text) || AD.test(text) || (!MONEY_MOVED.test(text) && (PROMO.test(text) || BILL_DUE.test(text)));
}

// v5 API — plan's hasPermission/openSettings don't exist
export async function hasNotificationAccess(): Promise<boolean> {
  const status: RNAndroidNotificationListenerPermissionStatus = await RNAndroidNotificationListener.getPermissionStatus();
  return status === 'authorized';
}

export function openNotificationSettings(): void {
  RNAndroidNotificationListener.requestPermission();
}
