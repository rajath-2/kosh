jest.mock('expo-constants', () => ({ __esModule: true, default: { expoConfig: { version: '1.0.7' } } }));
import AsyncStorage from '@react-native-async-storage/async-storage';
import { checkDue, checkForUpdate, dismissUpdate, isAutoCheckOn, isNewer, pickRelease, runScheduledCheck, setAutoCheckOn } from '../updateCheck';

const D = 24 * 60 * 60 * 1000;
const gh = (tag: string) => ({ ok: true, status: 200, json: async () => ({ tag_name: tag, assets: [{ name: `kosh-${tag.slice(1)}-arm64.apk`, browser_download_url: `u/${tag}`, size: 5 }] }) });
const fetchMock = jest.fn();

beforeEach(async () => {
  await AsyncStorage.clear();
  fetchMock.mockReset();
  globalThis.fetch = fetchMock as unknown as typeof fetch;
  jest.spyOn(console, 'error').mockImplementation(() => {});
});

test('isNewer compares numerically', () => {
  expect(isNewer('v1.0.10', '1.0.9')).toBe(true);
  expect(isNewer('1.0.7', '1.0.7')).toBe(false);
  expect(isNewer('v1.1', '1.0.9')).toBe(true);
  expect(isNewer('1.0.6', '1.0.7')).toBe(false);
  expect(isNewer('v2.0.0-beta', '1.0.0')).toBe(false);
});

test('pickRelease finds the arm64 apk or returns null', () => {
  const json = { tag_name: 'v1.0.8', assets: [
    { name: 'kosh-1.0.8-arm64.apk.sha256', browser_download_url: 'u1', size: 87 },
    { name: 'kosh-1.0.8-arm64.apk', browser_download_url: 'u2', size: 140_000_000 }] };
  expect(pickRelease(json)).toEqual({ version: '1.0.8', apkUrl: 'u2', apkSize: 140_000_000 });
  expect(pickRelease({ tag_name: 'v1.0.8', assets: [] })).toBeNull();
  expect(pickRelease(null)).toBeNull();
});

test('checkDue after 30 days or never', () => {
  expect(checkDue(null, 0)).toBe(true);
  expect(checkDue(0, 30 * D)).toBe(false);
  expect(checkDue(0, 30 * D + 1)).toBe(true);
});

test('auto check defaults on', async () => {
  expect(await isAutoCheckOn()).toBe(true);
  await setAutoCheckOn(false);
  expect(await isAutoCheckOn()).toBe(false);
});

test('runScheduledCheck: no fetch when off or not due; failure not recorded', async () => {
  await setAutoCheckOn(false);
  expect(await runScheduledCheck(100 * D)).toBeNull();
  expect(fetchMock).not.toHaveBeenCalled();
  await setAutoCheckOn(true);
  fetchMock.mockRejectedValueOnce(new TypeError('Network request failed'));
  expect(await runScheduledCheck(100 * D)).toBeNull();
  expect(await AsyncStorage.getItem('update.lastCheckAt')).toBeNull();
  fetchMock.mockResolvedValueOnce(gh('v1.0.7'));
  expect(await runScheduledCheck(100 * D)).toBeNull();
  expect(await AsyncStorage.getItem('update.lastCheckAt')).toBe(String(100 * D));
  expect(await runScheduledCheck(110 * D)).toBeNull(); // not due yet
  expect(fetchMock).toHaveBeenCalledTimes(2);
});

test('runScheduledCheck skips a dismissed version, shows a newer one', async () => {
  fetchMock.mockResolvedValueOnce(gh('v1.0.8'));
  expect(await runScheduledCheck(100 * D)).toEqual({ version: '1.0.8', apkUrl: 'u/v1.0.8', apkSize: 5 });
  await dismissUpdate('1.0.8');
  fetchMock.mockResolvedValueOnce(gh('v1.0.8'));
  expect(await runScheduledCheck(200 * D)).toBeNull();
  fetchMock.mockResolvedValueOnce(gh('v1.0.9'));
  expect((await runScheduledCheck(300 * D))?.version).toBe('1.0.9');
});

test('checkForUpdate surfaces errors and returns only newer releases', async () => {
  fetchMock.mockResolvedValueOnce({ ok: false, status: 500 });
  await expect(checkForUpdate()).rejects.toThrow('GitHub said 500');
  fetchMock.mockRejectedValueOnce(new TypeError('Network request failed'));
  await expect(checkForUpdate()).rejects.toThrow('Could not reach GitHub');
  fetchMock.mockResolvedValueOnce(gh('v1.0.7'));
  expect(await checkForUpdate()).toBeNull();
  fetchMock.mockResolvedValueOnce({ ok: true, status: 200, json: async () => ({ tag_name: 'v1.0.9', assets: [] }) });
  expect(await checkForUpdate()).toBeNull(); // no apk asset ⇒ nothing to offer
});

test('busy GitHub and bad replies get friendly messages', async () => {
  fetchMock.mockResolvedValueOnce({ ok: false, status: 403 });
  await expect(checkForUpdate()).rejects.toThrow('GitHub is busy, try again later');
  fetchMock.mockResolvedValueOnce({ ok: false, status: 429 });
  await expect(checkForUpdate()).rejects.toThrow('GitHub is busy, try again later');
  fetchMock.mockResolvedValueOnce({ ok: true, status: 200, json: async () => { throw new SyntaxError('Unexpected token <'); } });
  await expect(checkForUpdate()).rejects.toThrow('GitHub sent an unexpected reply');
});

test('a last check dated in the future (clock was ahead) does not block the monthly check', () => {
  expect(checkDue(100 * D, 10 * D)).toBe(true);
  expect(checkDue(100 * D, 99 * D)).toBe(false);
});
