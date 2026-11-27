import { requestSmsPermissionAsync, startSmsListenerServiceAsync } from 'expo-sms-listener';

// Called from onboarding / app start: runtime permission, then the foreground service that keeps SMS alive.
export async function enableSmsCapture(): Promise<boolean> {
  const { granted } = await requestSmsPermissionAsync();
  if (granted) await startSmsListenerServiceAsync();
  return granted;
}
