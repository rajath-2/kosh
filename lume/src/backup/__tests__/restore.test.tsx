import React from 'react';
import renderer, { act } from 'react-test-renderer';
import { SheetHostProvider } from '@/components/sheet/SheetHost';
import { useBackupRestore } from '../useBackupRestore';
import { encryptBackup } from '../backupCrypto';
import { importReplace } from '../BackupService';
import { pickBackupText } from '../backupFiles';

jest.mock('react-native-worklets', () => require('react-native-worklets/lib/module/mock'));
jest.mock('react-native-reanimated', () => require('react-native-reanimated/mock'));
jest.mock('expo-blur', () => {
  const R = require('react'); const { View } = require('react-native');
  return { BlurView: (p: any) => R.createElement(View, p), BlurTargetView: R.forwardRef((p: any, ref: any) => R.createElement(View, { ref, ...p })) };
});
jest.mock('react-native-gesture-handler', () => {
  const chain: any = new Proxy({}, { get: () => () => chain });
  return { Gesture: { Pan: () => chain }, GestureDetector: ({ children }: any) => children };
});
jest.mock('react-native-safe-area-context', () => ({ useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }) }));
jest.mock('@expo/vector-icons', () => { const { Text } = require('react-native'); return { MaterialIcons: Text, MaterialCommunityIcons: Text }; });
jest.mock('@/db/provider', () => { const db = {}; return { useDatabase: () => db }; });
jest.mock('../BackupService', () => ({ importReplace: jest.fn(async () => {}) }));
jest.mock('../backupFiles', () => ({ pickBackupText: jest.fn(), writePreImportSnapshot: jest.fn() }));

const plain = JSON.stringify({ version: 1, data: {} });
const rnd = (n: number) => Uint8Array.from({ length: n }, (_, i) => i);
let api: ReturnType<typeof useBackupRestore>;
function Harness({ onRestored }: { onRestored: () => void }) {
  api = useBackupRestore({ confirm: false, onRestored });
  return api.sheet;
}
const mount = async (onRestored: () => void) => {
  let r!: renderer.ReactTestRenderer;
  await act(async () => { r = renderer.create(<SheetHostProvider><Harness onRestored={onRestored} /></SheetHostProvider>); });
  return r;
};
const typePassword = async (r: renderer.ReactTestRenderer, pw: string) => {
  await act(async () => { r.root.find(n => n.props.label === 'Password' && n.props.onChangeText).props.onChangeText(pw); });
  await act(async () => { await r.root.find(n => n.props.label === 'Unlock and restore' && n.props.onPress).props.onPress(); });
};

beforeEach(() => jest.clearAllMocks());

test('an encrypted backup asks for its password, then restores and hands over', async () => {
  (pickBackupText as jest.Mock).mockResolvedValue(await encryptBackup(plain, 'secret-pass', rnd));
  const onRestored = jest.fn();
  const r = await mount(onRestored);
  await act(async () => { await api.start(); });
  await typePassword(r, 'secret-pass');
  expect(importReplace).toHaveBeenCalledWith(expect.anything(), plain, expect.anything());
  expect(onRestored).toHaveBeenCalled();
});

test('a wrong password restores nothing and says so', async () => {
  (pickBackupText as jest.Mock).mockResolvedValue(await encryptBackup(plain, 'secret-pass', rnd));
  const onRestored = jest.fn();
  const r = await mount(onRestored);
  await act(async () => { await api.start(); });
  await typePassword(r, 'nope-nope');
  expect(importReplace).not.toHaveBeenCalled();
  expect(onRestored).not.toHaveBeenCalled();
  expect(r.root.findAll(n => n.props.accessibilityRole === 'alert' && /Wrong password/.test(String(n.props.children))).length).toBeGreaterThan(0);
});

test('an older unencrypted backup restores directly; cancelling the picker does nothing', async () => {
  (pickBackupText as jest.Mock).mockResolvedValueOnce(null).mockResolvedValueOnce(plain);
  const onRestored = jest.fn();
  await mount(onRestored);
  await act(async () => { await api.start(); });
  expect(importReplace).not.toHaveBeenCalled();
  await act(async () => { await api.start(); });
  expect(importReplace).toHaveBeenCalledWith(expect.anything(), plain, expect.anything());
  expect(onRestored).toHaveBeenCalledTimes(1);
});
