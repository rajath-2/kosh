import { parsePrefs } from '../theme';

test('stored theme prefs fall back to defaults when missing, corrupt or unknown', () => {
  expect(parsePrefs(null)).toEqual({ theme: 'material', mode: 'system' });
  expect(parsePrefs('{oops')).toEqual({ theme: 'material', mode: 'system' });
  expect(parsePrefs('{"theme":"lava","mode":"dim"}')).toEqual({ theme: 'material', mode: 'system' });
  expect(parsePrefs('{"theme":"ocean","mode":"dark"}')).toEqual({ theme: 'ocean', mode: 'dark' });
  expect(parsePrefs('{"theme":"material","mode":"light"}')).toEqual({ theme: 'material', mode: 'light' });
});
