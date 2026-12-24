import AsyncStorage from '@react-native-async-storage/async-storage';
import * as LocalAuthentication from 'expo-local-authentication';

const LOCK_KEY = 'appLockEnabled';
const BG_KEY = 'lastBackgroundAt';

// Resume only; cold start is gated by gateDecision.
export function shouldRequireUnlock(args: { appLockEnabled: boolean; lastBackgroundAt: number | null; now: number }): boolean {
  if (!args.appLockEnabled) return false;
  // Like banking apps: leaving the app (home, app switch, a picker) locks it; no grace period.
  return args.lastBackgroundAt !== null;
}

export type Probe = boolean | 'error';

// Fail closed: only "lock off" or "device affirmatively has no lock" unlocks; errors keep the gate up (retry via Unlock).
export function gateDecision(enabled: Probe, deviceAvailable: Probe): 'unlock' | 'lock' {
  if (enabled === false) return 'unlock';
  if (deviceAvailable === false) return 'unlock';
  return 'lock';
}

export async function isAppLockEnabled(): Promise<boolean> {
  return (await AsyncStorage.getItem(LOCK_KEY)) === 'true';
}

export async function setAppLockEnabled(enabled: boolean): Promise<void> {
  await AsyncStorage.setItem(LOCK_KEY, String(enabled));
}

export async function markBackgrounded(): Promise<void> {
  await AsyncStorage.setItem(BG_KEY, String(Date.now()));
}

export async function clearBackgrounded(): Promise<void> {
  await AsyncStorage.removeItem(BG_KEY);
}

export async function deviceLockAvailable(): Promise<boolean> {
  // PIN, pattern or password counts: the prompt falls back to it when there is no fingerprint or face.
  return (await LocalAuthentication.getEnrolledLevelAsync()) !== LocalAuthentication.SecurityLevel.NONE;
}

export async function requestUnlock(): Promise<boolean> {
  const res = await LocalAuthentication.authenticateAsync({ promptMessage: 'Unlock Kosh', disableDeviceFallback: false });
  return res.success;
}
