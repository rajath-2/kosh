import { requireOptionalNativeModule } from 'expo';
import { Directory, File, Paths } from 'expo-file-system';
import { checkForUpdate, runScheduledCheck, type Release } from './updateCheck';

type AppUpdater = { canInstall(): boolean; openInstallSettings(): void; install(path: string): void };
const native = () => requireOptionalNativeModule<AppUpdater>('AppUpdater');

// Module-level so a ~140 MB download survives leaving Settings, like the model download.
// banner: the monthly check found `release` and the Home card hasn't been dismissed.
export type UpdateState = { phase: 'idle' | 'checking' | 'downloading' | 'ready'; release: Release | null; progress: number | null; error: string | null; upToDate: boolean; banner: boolean };
let state: UpdateState = { phase: 'idle', release: null, progress: null, error: null, upToDate: false, banner: false };
let abort: AbortController | null = null;
const listeners = new Set<() => void>();
const set = (s: Partial<UpdateState>) => { state = { ...state, ...s }; listeners.forEach(l => l()); };
export const getUpdateState = () => state;
export const subscribeUpdate = (l: () => void) => { listeners.add(l); return () => { listeners.delete(l); }; };
export const hideBanner = () => set({ banner: false });

// Once per app session, in module state: Home remounts (e.g. after a backup restore) must not lose the result.
let scheduled = false;
export function runScheduledOnce(): void {
  if (scheduled) return;
  scheduled = true;
  runScheduledCheck().then(r => { if (r && !state.release) set({ release: r, upToDate: false, banner: true }); });
}

const dir = () => new Directory(Paths.cache, 'updates');
const message = (e: unknown, fallback: string) => (e instanceof Error ? e.message : fallback);

export async function checkNow(): Promise<void> {
  if (state.phase === 'checking' || state.phase === 'downloading') return;
  set({ phase: 'checking', error: null, upToDate: false });
  try { const r = await checkForUpdate(); set({ phase: 'idle', release: r, upToDate: !r }); }
  catch (e) { set({ phase: 'idle', error: message(e, 'Update check failed') }); }
}

export async function downloadAndInstall(): Promise<void> {
  const r = state.release, n = native();
  if (!r || abort) return;
  if (!n) { set({ error: "This build can't install updates. Download the APK from GitHub." }); return; }
  if (!n.canInstall()) {
    n.openInstallSettings();
    set({ error: 'Allow "Install unknown apps" for Kosh, then tap again' });
    return;
  }
  const done = new File(dir(), `kosh-${r.version}.apk`);
  // Backed out of the installer: reopen it with the APK we already have instead of downloading ~140 MB again.
  if (state.phase === 'ready' && done.exists) { n.install(done.uri.replace(/^file:\/\//, '')); return; }
  const ac = (abort = new AbortController());
  set({ phase: 'downloading', progress: 0, error: null });
  const tmp = new File(dir(), `kosh-${r.version}.apk.part`);
  try {
    // Fresh folder per download: at most one APK on disk, whatever versions were skipped or left uninstalled.
    if (dir().exists) dir().delete();
    dir().create({ intermediates: true });
    await File.downloadFileAsync(r.apkUrl, tmp, {
      signal: ac.signal,
      onProgress: p => { if (p.totalBytes > 0) set({ progress: p.bytesWritten / p.totalBytes }); },
    });
    if (tmp.size !== r.apkSize) throw new Error('Download incomplete, try again');
    const apk = new File(dir(), `kosh-${r.version}.apk`);
    if (apk.exists) apk.delete();
    await tmp.move(apk);
    n.install(apk.uri.replace(/^file:\/\//, ''));
    set({ phase: 'ready', progress: null });
  } catch (e) {
    if (tmp.exists) tmp.delete();
    set({ phase: 'idle', progress: null, error: ac.signal.aborted ? null : message(e, 'Download failed') });
  } finally { abort = null; }
}

export const cancelUpdateDownload = () => abort?.abort();

// Filesystem only (no network): drop APKs from earlier updates on app start.
export function cleanupOldApks(): void {
  if (abort) return; // a download is writing into this folder
  try { const d = dir(); if (d.exists) d.delete(); } catch (e) { console.error('update cleanup failed', e); }
}
