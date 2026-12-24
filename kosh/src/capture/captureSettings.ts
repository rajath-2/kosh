import AsyncStorage from '@react-native-async-storage/async-storage';

const KEY = 'notificationCaptureEnabled';

/** Whether bank/UPI-app notifications are read at all (on unless turned off; SMS capture is separate). */
export async function isNotificationCaptureOn(): Promise<boolean> {
  return (await AsyncStorage.getItem(KEY)) !== 'false';
}

export async function setNotificationCaptureOn(on: boolean): Promise<void> {
  await AsyncStorage.setItem(KEY, String(on));
}

const SMS_KEY = 'smsCaptureEnabled';

/** Whether bank SMS are read (on unless turned off; independent of notification reading). */
export async function isSmsCaptureOn(): Promise<boolean> {
  return (await AsyncStorage.getItem(SMS_KEY)) !== 'false';
}

export async function setSmsCaptureOn(on: boolean): Promise<void> {
  if (on) await setSmsScannedAt(Date.now()); // messages that came while reading was off stay unread
  await AsyncStorage.setItem(SMS_KEY, String(on));
}

const SCAN_KEY = 'smsScannedAt';
const readTime = async (key: string) => Number(await AsyncStorage.getItem(key)) || null;

/** Up to when the SMS inbox has been checked for messages the live receiver missed (see smsInbox). */
export const getSmsScannedAt = () => readTime(SCAN_KEY);
export const setSmsScannedAt = (at: number) => AsyncStorage.setItem(SCAN_KEY, String(at));

const lastKey = (channel: 'sms' | 'notification') => `lastCapture.${channel}`;
/** When a bank/UPI message last reached Kosh on this channel, shown in Settings so a dead channel is noticed. */
export const getLastCapture = (channel: 'sms' | 'notification') => readTime(lastKey(channel));
export async function noteCapture(channel: 'sms' | 'notification', at = Date.now()): Promise<void> {
  if (at > ((await getLastCapture(channel)) ?? 0)) await AsyncStorage.setItem(lastKey(channel), String(at));
}
