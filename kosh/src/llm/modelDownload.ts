import { downloadModel, isModelReady } from './model';

// Module-level so the download (~800MB) survives leaving Settings; only cancel() aborts it.
export type DownloadState = { progress: number | null; error: string | null; ready: boolean };
let state: DownloadState | null = null; // lazy so importing this module never touches the filesystem
let abort: AbortController | null = null;
const listeners = new Set<() => void>();
const set = (s: DownloadState) => { state = s; listeners.forEach(l => l()); };
export const getDownloadState = (): DownloadState => (state ??= { progress: null, error: null, ready: isModelReady() });
export const markModelDeleted = () => set({ ...getDownloadState(), ready: isModelReady() });
export const subscribeDownload = (l: () => void) => { listeners.add(l); return () => { listeners.delete(l); }; };

export async function startDownload(): Promise<void> {
  if (abort) return;
  const ac = (abort = new AbortController());
  set({ progress: 0, error: null, ready: false });
  try { await downloadModel(f => set({ progress: f, error: null, ready: false }), ac.signal); set({ progress: null, error: null, ready: isModelReady() }); }
  catch (e) { set({ progress: null, error: ac.signal.aborted ? null : e instanceof Error ? e.message : 'Download failed', ready: isModelReady() }); }
  finally { abort = null; }
}
export const cancelDownload = () => abort?.abort();
