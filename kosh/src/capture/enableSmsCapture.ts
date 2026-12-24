import { requestSmsPermissionAsync } from 'expo-sms-listener';

// Only the permission is needed: Android starts Kosh for each new SMS (the library's manifest receiver), even when it is closed.
// The library's keep-alive service must stay unused: it is capped at 6 hours a day on Android 15+ and then crashes the app.
export async function enableSmsCapture(): Promise<boolean> {
  return (await requestSmsPermissionAsync()).granted;
}
