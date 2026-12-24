import RNAndroidNotificationListener, {
  RNAndroidNotificationListenerHeadlessJsName,
  RNAndroidNotificationListenerPermissionStatus,
} from 'react-native-android-notification-listener';
import { ALLOWED_NOTIFICATION_PACKAGES } from './allowlists';
import { captureService } from './CaptureService';
import { isNotificationCaptureOn, noteCapture } from './captureSettings';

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
  const str = (k: string) => (typeof obj[k] === 'string' && obj[k] ? (obj[k] as string).trim() : '');
  // UPI apps often put the amount in the title ("₹250 paid to X") and only "Tap to view" in the text; the expanded
  // (big) text, when present, is the full body that text truncates.
  const title = str('title'), body = str('bigText') || str('text');
  return {
    app: typeof obj.app === 'string' ? obj.app : undefined,
    text: (title && !body.includes(title) ? [title, body].filter(Boolean).join(': ') : body) || undefined,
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
  noteCapture('notification').catch(e => console.error('capture time save failed', e));
  const text = parsed.text ?? '';
  if (!text || isNotificationNoise(text)) return;
  try { await captureService.ingest('notification', packageName, text, parsed.time ?? Date.now()); }
  catch (e) { console.error('notification ingest failed', e); } // log and return: rethrowing leaves the native headless task unfinished (wake lock held)
}

// Noise: OTPs, promotions, bill-due reminders — drop before storage (plan §3.1).
// Promo/bill-due words don't make a real money movement noise ("UPI AutoPay … debited Rs 499"); OTPs always are.
// A bare "Rs <n>" doesn't exempt: bill-due reminders and offers carry amounts too.
const MONEY_MOVED = /\b(debit\w*|credited|deducted|charged|transferred|auto-?debit|withdrawn|spent|paid|sent|received)\b/i;
// Standard footers on real alerts; their words (OTP, apply) say nothing about the message.
const FOOTER = /\b(never|do not|don'?t)\s+(ever\s+)?(share|disclose|reveal)\b[^.!\n]*|\b(t\s?&\s?cs?|terms(\s+(and|&)\s+conditions)?|conditions|charges)\s+apply\b/gi;
// "failed" about an earlier payment whose money has already come back; "will be credited" has not.
const CAME_BACK = /(?<!\bbe )\b(credited|refunded|reversed)\b/i;
export function isNoise(original: string): boolean {
  const text = original.replace(FOOTER, ' ');
  const OTP = /\b(otp|one[\s-]?time password)\b/i;
  const PROMO = /\b(offer|discount|cashback)\b|%/i;
  const BILL_DUE = /\b(due|autopay|statement)\b/i;
  // Bank service SMS (PIN reset, KYC, "thanks for using the app") carry no amount; declined/failed txns moved no money.
  const NO_AMOUNT = !/(rs\.?|inr|₹)\s*:?\s*\d/i.test(text);
  const NOT_DONE = /\b(declined|failed)\b/i;
  // Ads (e.g. a UPI app's loan offer) can carry "credited"/"₹" too; real txn alerts never say these, so they are noise outright.
  const AD = /\b(pre-?approved|apply|eligible|up ?to|instant(ly)? (loan|credit|cash)|get (a |an |your )?(personal |instant )?loan|loan (offer|of|up))\b/i;
  return OTP.test(text) || NO_AMOUNT || (NOT_DONE.test(text) && !CAME_BACK.test(text)) || AD.test(text) || (!MONEY_MOVED.test(text) && (PROMO.test(text) || BILL_DUE.test(text)));
}

/**
 * Notifications are mostly ads, so unlike bank SMS they must positively look like money that moved: a money verb and
 * no reward/scratch-card wording (UPI-app rewards; real cashback still arrives as a bank credit).
 */
const MOVED_NOTIF = /\b(successful(ly)?|paid you|sent you)\b/i;
const REWARD = /\b(rewards?|scratch(ed)? ?card|you('ve| have)? won|win|earn(ed)?|claim|unlock(ed)?|recharge now|pay now|try|invite|refer\w*)\b/i;
export function isNotificationNoise(text: string): boolean {
  return isNoise(text) || !(MONEY_MOVED.test(text) || MOVED_NOTIF.test(text)) || REWARD.test(text);
}

// v5 API — plan's hasPermission/openSettings don't exist
export async function hasNotificationAccess(): Promise<boolean> {
  const status: RNAndroidNotificationListenerPermissionStatus = await RNAndroidNotificationListener.getPermissionStatus();
  return status === 'authorized';
}

export function openNotificationSettings(): void {
  RNAndroidNotificationListener.requestPermission();
}
