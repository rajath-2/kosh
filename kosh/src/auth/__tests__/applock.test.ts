import { gateDecision, shouldRequireUnlock } from '../AppLock';

const now = 1_000_000_000;
const base = { appLockEnabled: true, lastBackgroundAt: null as number | null, now };

test('like banking apps: any return from the background requires unlock, even after 1 second', () => {
  expect(shouldRequireUnlock({ ...base, lastBackgroundAt: now - 1000 })).toBe(true);
  expect(shouldRequireUnlock({ ...base, lastBackgroundAt: now - 3 * 60 * 1000 })).toBe(true);
});
test('resume with no recorded background does not lock', () => {
  expect(shouldRequireUnlock(base)).toBe(false);
});
test('lock disabled never requires unlock', () => {
  expect(shouldRequireUnlock({ ...base, appLockEnabled: false, lastBackgroundAt: now - 3 * 60 * 1000 })).toBe(false);
});

describe('gateDecision', () => {
  test.each([
    [false, true, 'unlock'], [false, 'error', 'unlock'], [false, false, 'unlock'],
    [true, false, 'unlock'], ['error', false, 'unlock'],
    [true, true, 'lock'], [true, 'error', 'lock'], ['error', true, 'lock'], ['error', 'error', 'lock'],
  ] as const)('enabled=%s device=%s -> %s', (e, d, out) => {
    expect(gateDecision(e, d)).toBe(out);
  });
});
