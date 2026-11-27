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
  await AsyncStorage.setItem(SMS_KEY, String(on));
}
