import AsyncStorage from '@react-native-async-storage/async-storage';
import Constants from 'expo-constants';

// Network only happens inside fetchLatest(), called on a user tap or a due monthly check.
const LATEST_URL = 'https://api.github.com/repos/rajath-2/kosh/releases/latest';
const AUTO_KEY = 'update.autoCheck';
const LAST_KEY = 'update.lastCheckAt';
const DISMISS_KEY = 'update.dismissedVersion';
export const CHECK_EVERY_MS = 30 * 24 * 60 * 60 * 1000;

export type Release = { version: string; apkUrl: string; apkSize: number };

const parts = (v: string) => v.replace(/^v/, '').split('.');

export function isNewer(remote: string, local: string): boolean {
  const r = parts(remote), l = parts(local);
  if (![...r, ...l].every(p => /^\d+$/.test(p))) return false;
  for (let i = 0; i < Math.max(r.length, l.length); i++) {
    const d = Number(r[i] ?? 0) - Number(l[i] ?? 0);
    if (d) return d > 0;
  }
  return false;
}

export function pickRelease(json: unknown): Release | null {
  const j = json as { tag_name?: unknown; assets?: { name?: unknown; browser_download_url?: unknown; size?: unknown }[] } | null;
  if (!j || typeof j.tag_name !== 'string' || !Array.isArray(j.assets)) return null;
  const a = j.assets.find(x => typeof x.name === 'string' && x.name.endsWith('-arm64.apk'));
  if (!a || typeof a.browser_download_url !== 'string' || typeof a.size !== 'number') return null;
  return { version: j.tag_name.replace(/^v/, ''), apkUrl: a.browser_download_url, apkSize: a.size };
}

// abs: a check stamped while the clock was ahead must not block checks until that future date.
export const checkDue = (lastCheckAt: number | null, now: number) => lastCheckAt === null || Math.abs(now - lastCheckAt) > CHECK_EVERY_MS;
export const currentVersion = () => Constants.expoConfig?.version ?? '0.0.0';

export async function fetchLatest(): Promise<Release | null> {
  const ac = new AbortController();
  const t = setTimeout(() => ac.abort(), 15_000);
  let res: Response;
  try { res = await fetch(LATEST_URL, { signal: ac.signal, headers: { Accept: 'application/vnd.github+json' } }); }
  catch { throw new Error('Could not reach GitHub'); }
  finally { clearTimeout(t); }
  if (res.status === 403 || res.status === 429) throw new Error('GitHub is busy, try again later'); // rate limit
  if (!res.ok) throw new Error(`GitHub said ${res.status}`);
  let json: unknown;
  try { json = await res.json(); } catch { throw new Error('GitHub sent an unexpected reply'); }
  return pickRelease(json);
}

export async function checkForUpdate(now = Date.now()): Promise<Release | null> {
  const r = await fetchLatest();
  await AsyncStorage.setItem(LAST_KEY, String(now));
  return r && isNewer(r.version, currentVersion()) ? r : null;
}

export const isAutoCheckOn = async () => (await AsyncStorage.getItem(AUTO_KEY)) !== 'false';
export const setAutoCheckOn = (v: boolean) => AsyncStorage.setItem(AUTO_KEY, String(v));
export const dismissUpdate = (version: string) => AsyncStorage.setItem(DISMISS_KEY, version);

export async function runScheduledCheck(now = Date.now()): Promise<Release | null> {
  try {
    if (!(await isAutoCheckOn())) return null;
    const last = Number(await AsyncStorage.getItem(LAST_KEY)) || null;
    if (!checkDue(last, now)) return null;
    const r = await checkForUpdate(now);
    const dismissed = await AsyncStorage.getItem(DISMISS_KEY);
    return r && (!dismissed || isNewer(r.version, dismissed)) ? r : null;
  } catch (e) {
    console.error('scheduled update check failed', e);
    return null;
  }
}
