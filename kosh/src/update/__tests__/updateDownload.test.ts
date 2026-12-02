const mockNative = { canInstall: jest.fn(() => true), openInstallSettings: jest.fn(), install: jest.fn() };
let mockHasNative = true;
jest.mock('expo', () => ({ requireOptionalNativeModule: () => (mockHasNative ? mockNative : null) }));
jest.mock('../updateCheck', () => ({ checkForUpdate: jest.fn(), runScheduledCheck: jest.fn() }));

// Minimal in-memory expo-file-system: mockSizes keyed by path.
const mockSizes = new Map<string, number>();
const mockDeleted: string[] = [];
let mockDownloadSize = 0;
let mockCreateThrows = false;
let mockDownloadGate: Promise<void> | null = null;
jest.mock('expo-file-system', () => {
  class Directory {
    uri: string;
    constructor(...p: (string | { uri: string })[]) { this.uri = p.map(x => (typeof x === 'string' ? x : x.uri)).join('/'); }
    get exists() { return [...mockSizes.keys()].some(k => k.startsWith(this.uri)); }
    create() { if (mockCreateThrows) throw new Error('disk full'); }
    delete() { mockDeleted.push(this.uri); for (const k of [...mockSizes.keys()]) if (k.startsWith(this.uri)) mockSizes.delete(k); }
  }
  class File extends Directory {
    get exists() { return mockSizes.has(this.uri); }
    get size() { return mockSizes.get(this.uri) ?? 0; }
    delete() { mockDeleted.push(this.uri); mockSizes.delete(this.uri); }
    async move(dest: File) { mockSizes.set(dest.uri, this.size); mockSizes.delete(this.uri); this.uri = dest.uri; }
    static downloadFileAsync = jest.fn(async (_url: string, to: File, opts: { onProgress?: (p: { bytesWritten: number; totalBytes: number }) => void }) => {
      opts.onProgress?.({ bytesWritten: 1, totalBytes: 2 });
      if (mockDownloadGate) await mockDownloadGate;
      mockSizes.set(to.uri, mockDownloadSize);
    });
  }
  return { File, Directory, Paths: { cache: { uri: 'file:///cache' } } };
});

import { File } from 'expo-file-system';
import { checkForUpdate } from '../updateCheck';
import { checkNow, cleanupOldApks, downloadAndInstall, getUpdateState } from '../updateDownload';

// Make `rel` the available release through the public check path.
const setAvailable = async (r: typeof rel) => { (checkForUpdate as jest.Mock).mockResolvedValueOnce(r); await checkNow(); };

const rel = { version: '1.0.8', apkUrl: 'https://x/kosh-1.0.8-arm64.apk', apkSize: 100 };

beforeEach(() => {
  mockSizes.clear(); mockDeleted.length = 0; jest.clearAllMocks();
  mockNative.canInstall.mockReturnValue(true);
  mockHasNative = true; mockCreateThrows = false; mockDownloadGate = null;
  jest.spyOn(console, 'error').mockImplementation(() => {});
});

test('checkNow: up to date, available, error', async () => {
  (checkForUpdate as jest.Mock).mockResolvedValueOnce(null);
  await checkNow();
  expect(getUpdateState()).toMatchObject({ phase: 'idle', upToDate: true, release: null, error: null });
  (checkForUpdate as jest.Mock).mockResolvedValueOnce(rel);
  await checkNow();
  expect(getUpdateState()).toMatchObject({ phase: 'idle', upToDate: false, release: rel, error: null });
  (checkForUpdate as jest.Mock).mockRejectedValueOnce(new Error('Could not reach GitHub'));
  await checkNow();
  expect(getUpdateState()).toMatchObject({ phase: 'idle', error: 'Could not reach GitHub' });
});

test('downloadAndInstall opens settings when installs are not allowed', async () => {
  mockNative.canInstall.mockReturnValue(false);
  await setAvailable(rel);
  await downloadAndInstall();
  expect(mockNative.openInstallSettings).toHaveBeenCalled();
  expect(File.downloadFileAsync).not.toHaveBeenCalled();
  expect(mockNative.install).not.toHaveBeenCalled();
  expect(getUpdateState().error).toMatch(/Install unknown apps/);
});

test('size mismatch deletes the file and never installs', async () => {
  mockDownloadSize = 99;
  await setAvailable(rel);
  await downloadAndInstall();
  expect(mockNative.install).not.toHaveBeenCalled();
  expect(getUpdateState()).toMatchObject({ phase: 'idle', progress: null, error: 'Download incomplete, try again' });
  expect(mockSizes.size).toBe(0);
});

test('good download installs from a plain path', async () => {
  mockDownloadSize = 100;
  await setAvailable(rel);
  await downloadAndInstall();
  expect(mockNative.install).toHaveBeenCalledWith('/cache/updates/kosh-1.0.8.apk');
  expect(getUpdateState()).toMatchObject({ phase: 'ready', error: null, progress: null });
});

test('after backing out of the installer, tapping again reinstalls the downloaded APK without re-downloading', async () => {
  mockDownloadSize = 100;
  await setAvailable(rel);
  await downloadAndInstall();
  await downloadAndInstall();
  expect(File.downloadFileAsync).toHaveBeenCalledTimes(1);
  expect(mockNative.install).toHaveBeenCalledTimes(2);
  expect(mockNative.install).toHaveBeenLastCalledWith('/cache/updates/kosh-1.0.8.apk');
});

test('downloading a newer update clears APKs left from earlier ones (skipped versions included)', async () => {
  mockSizes.set('file:///cache/updates/kosh-1.0.8.apk', 100);        // downloaded, installer cancelled
  mockSizes.set('file:///cache/updates/kosh-1.0.9.apk.part', 40);    // interrupted download
  mockDownloadSize = 100;
  await setAvailable({ ...rel, version: '1.0.12' });
  await downloadAndInstall();
  expect([...mockSizes.keys()]).toEqual(['file:///cache/updates/kosh-1.0.12.apk']);
});

test('cleanupOldApks removes the updates folder', () => {
  mockSizes.set('file:///cache/updates/kosh-1.0.7.apk', 5);
  cleanupOldApks();
  expect(mockSizes.size).toBe(0);
});

test('a folder error mid-start leaves the row usable, not stuck downloading', async () => {
  mockCreateThrows = true;
  await setAvailable({ ...rel, version: '1.0.9' });
  await downloadAndInstall();
  expect(getUpdateState()).toMatchObject({ phase: 'idle', progress: null, error: 'disk full' });
  mockCreateThrows = false; mockDownloadSize = 100;
  await downloadAndInstall(); // retry works in the same session
  expect(mockNative.install).toHaveBeenCalledWith('/cache/updates/kosh-1.0.9.apk');
});

test('cleanupOldApks leaves a download in progress alone', async () => {
  let open!: () => void;
  mockDownloadGate = new Promise(res => { open = res; });
  mockDownloadSize = 100;
  await setAvailable({ ...rel, version: '1.0.10' });
  const p = downloadAndInstall();
  await Promise.resolve();
  cleanupOldApks();
  expect(mockDeleted).not.toContain('file:///cache/updates');
  open(); await p;
  expect(mockNative.install).toHaveBeenCalledWith('/cache/updates/kosh-1.0.10.apk');
});

test('without the native module, Download explains instead of doing nothing', async () => {
  mockHasNative = false;
  await setAvailable({ ...rel, version: '1.0.11' });
  await downloadAndInstall();
  expect(getUpdateState().error).toBe("This build can't install updates. Download the APK from GitHub.");
  expect(File.downloadFileAsync).not.toHaveBeenCalled();
});
