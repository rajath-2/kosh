const mockNative = { canInstall: jest.fn(() => true), openInstallSettings: jest.fn(), install: jest.fn() };
jest.mock('expo', () => ({ requireOptionalNativeModule: () => mockNative }));
jest.mock('../updateCheck', () => ({ checkForUpdate: jest.fn(), runScheduledCheck: jest.fn() }));

// Minimal in-memory expo-file-system: mockSizes keyed by path.
const mockSizes = new Map<string, number>();
const mockDeleted: string[] = [];
let mockDownloadSize = 0;
jest.mock('expo-file-system', () => {
  class Directory {
    uri: string;
    constructor(...p: (string | { uri: string })[]) { this.uri = p.map(x => (typeof x === 'string' ? x : x.uri)).join('/'); }
    get exists() { return [...mockSizes.keys()].some(k => k.startsWith(this.uri)); }
    create() {}
    delete() { mockDeleted.push(this.uri); for (const k of [...mockSizes.keys()]) if (k.startsWith(this.uri)) mockSizes.delete(k); }
  }
  class File extends Directory {
    get exists() { return mockSizes.has(this.uri); }
    get size() { return mockSizes.get(this.uri) ?? 0; }
    delete() { mockDeleted.push(this.uri); mockSizes.delete(this.uri); }
    async move(dest: File) { mockSizes.set(dest.uri, this.size); mockSizes.delete(this.uri); this.uri = dest.uri; }
    static downloadFileAsync = jest.fn(async (_url: string, to: File, opts: { onProgress?: (p: { bytesWritten: number; totalBytes: number }) => void }) => {
      opts.onProgress?.({ bytesWritten: 1, totalBytes: 2 });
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

test('cleanupOldApks removes the updates folder', () => {
  mockSizes.set('file:///cache/updates/kosh-1.0.7.apk', 5);
  cleanupOldApks();
  expect(mockSizes.size).toBe(0);
});
