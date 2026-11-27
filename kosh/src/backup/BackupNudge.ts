import AsyncStorage from '@react-native-async-storage/async-storage';

const EXPORT_KEY = 'backup.lastExportAt';
const DISMISS_KEY = 'backup.nudgeDismissedAt';
export const NUDGE_MS = 30 * 24 * 60 * 60 * 1000;

// Never exported + never dismissed (both null) => due.
export function nudgeDue(lastExportAt: number | null, dismissedAt: number | null, now: number): boolean {
  return now - Math.max(lastExportAt ?? 0, dismissedAt ?? 0) > NUDGE_MS;
}

async function readNum(key: string): Promise<number | null> {
  const v = Number(await AsyncStorage.getItem(key));
  return v > 0 ? v : null;
}

export const getLastExportAt = () => readNum(EXPORT_KEY);
export const markExported = (now = Date.now()) => AsyncStorage.setItem(EXPORT_KEY, String(now));
export const dismissNudge = (now = Date.now()) => AsyncStorage.setItem(DISMISS_KEY, String(now));
export async function isNudgeDue(now = Date.now()): Promise<boolean> {
  return nudgeDue(await readNum(EXPORT_KEY), await readNum(DISMISS_KEY), now);
}
