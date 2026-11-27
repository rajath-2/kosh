import React from 'react';
import { Text, ScrollView } from 'react-native';
import renderer, { act } from 'react-test-renderer';
import { SheetHostProvider } from '../sheet/SheetHost';
import { BlurSheet } from '../BlurSheet';
import { ManualEntryModal } from '../ManualEntryModal';
import { CategoryPickerSheet } from '../CategoryPickerSheet';
import { AddOwedSheet } from '../AddOwedSheet';
import { LumeChip } from '../LumeChip';
import { TabBar } from '@/navigation/TabBar';
import * as Reanimated from 'react-native-reanimated';

jest.mock('@expo/vector-icons', () => { const { Text } = require('react-native'); return { MaterialIcons: Text, MaterialCommunityIcons: Text }; });
jest.mock('react-native-haptic-feedback', () => ({ trigger: () => {} }));
jest.mock('@/hooks/useCategories', () => ({ useCategories: () => ({ categories: [], pickable: [] }) }));
jest.mock('@/db/provider', () => { const db = { get: () => ({ query: () => ({ fetch: async () => [] }) }) }; return { useDatabase: () => db }; }); // stable, like the real hook
jest.mock('@/hooks/useOwnAccounts', () => ({ useOwnAccounts: () => [] }));

jest.mock('react-native-worklets', () => require('react-native-worklets/lib/module/mock'));
jest.mock('react-native-reanimated', () => require('react-native-reanimated/mock'));
jest.mock('expo-blur', () => {
  const R = require('react'); const { View } = require('react-native');
  return { BlurView: (p: any) => R.createElement(View, { testID: 'BlurView', ...p }), BlurTargetView: R.forwardRef((p: any, ref: any) => R.createElement(View, { testID: 'BlurTarget', ref, ...p })) };
});
jest.mock('react-native-gesture-handler', () => {
  const { View } = require('react-native');
  const chain: any = new Proxy({}, { get: () => () => chain });
  return { Gesture: { Pan: () => chain }, GestureDetector: ({ children }: any) => children, GestureHandlerRootView: View };
});
jest.mock('react-native-safe-area-context', () => ({ useSafeAreaInsets: () => ({ top: 24, bottom: 32, left: 0, right: 0 }) }));

const mount = async (el: React.ReactElement) => { let r!: renderer.ReactTestRenderer; await act(async () => { r = renderer.create(el); }); return r; };

const host = (el: React.ReactElement) => mount(<SheetHostProvider>{el}</SheetHostProvider>);
const flat = (style: any): any => Object.assign({}, ...[style].flat(Infinity).filter(Boolean));

test('sheet content renders in the host', async () => {
  const r = await host(<BlurSheet visible onClose={() => {}}><Text>hello</Text></BlurSheet>);
  expect(r.root.findAllByType(Text).some(t => t.props.children === 'hello')).toBe(true);
});

test('docked tab bar draws no BlurView (it would sit inside its own blur target)', async () => {
  const routes = ['index', 'history'].map(name => ({ key: name, name, params: undefined }));
  const props: any = {
    state: { index: 0, routes }, insets: { bottom: 0, top: 0, left: 0, right: 0 },
    descriptors: Object.fromEntries(routes.map(r => [r.key, { options: { title: r.name } }])),
    navigation: { emit: () => ({ defaultPrevented: false }), navigate: () => {} },
  };
  const r = await host(<TabBar {...props} />);
  expect(r.root.findAll(n => n.props.testID === 'BlurView')).toHaveLength(0);
});

test('every scroll area in the manual-entry sheet keeps taps while the keyboard is up (Save works on first tap)', async () => {
  const r = await host(<ManualEntryModal visible onClose={() => {}} />);
  const scrolls = r.root.findAllByType(ScrollView);
  expect(scrolls.length).toBeGreaterThan(0);
  for (const sv of scrolls) expect(sv.props.keyboardShouldPersistTaps).toBe('handled');
});

test('screen behind an open sheet is hidden from TalkBack, and visible again once it closes', async () => {
  const r = await host(<BlurSheet visible onClose={() => {}}><Text>x</Text></BlurSheet>);
  const target = () => r.root.find(n => n.props.testID === 'BlurTarget' && typeof n.type !== 'string');
  expect(target().props.importantForAccessibility).toBe('no-hide-descendants');
  await act(async () => { r.update(<SheetHostProvider><Text>plain</Text></SheetHostProvider>); });
  expect(target().props.importantForAccessibility).toBe('auto');
});

test('category list inside the sheet can scroll on its own (nested scroll)', async () => {
  const r = await host(<CategoryPickerSheet txnId="t1" usage={{}} onClose={() => {}} />);
  // the sheet's own body ScrollView is the one with keyboardShouldPersistTaps; the category list is the other one
  const list = r.root.findAllByType(ScrollView).filter(sv => sv.props.keyboardShouldPersistTaps !== 'handled');
  expect(list).toHaveLength(1);
  expect(list[0].props.nestedScrollEnabled).toBe(true);
});

test('drag handle is a 48dp target that TalkBack can activate to close', async () => {
  const onClose = jest.fn();
  const r = await host(<BlurSheet visible onClose={onClose}><Text>x</Text></BlurSheet>);
  const handle = r.root.find(n => n.props.accessibilityLabel === 'Close sheet' && typeof n.type !== 'string' && n.props.onPress);
  expect(flat(handle.props.style).height).toBeGreaterThanOrEqual(48);
  expect(handle.props.accessibilityRole).toBe('button');
  await act(async () => { handle.props.onPress(); });
  expect(onClose).toHaveBeenCalled();
});

test('no empty gesture-bar band above the keyboard: bottom inset spacer collapses while the keyboard is open', async () => {
  const spy = jest.spyOn(Reanimated, 'useAnimatedKeyboard').mockReturnValue({ height: { value: 300 }, state: { value: 2 } } as any);
  const r = await host(<BlurSheet visible onClose={() => {}}><Text>x</Text></BlurSheet>);
  const spacer = r.root.find(n => n.props.testID === 'sheet-bottom-inset' && typeof n.type !== 'string');
  expect(flat(spacer.props.style).height).toBe(0);
  spy.mockRestore();
});

test('manual-entry form has no scroll area of its own (a nested one clipped Date and Save out of view)', async () => {
  const r = await host(<ManualEntryModal visible onClose={() => {}} />);
  expect(r.root.findAllByType(ScrollView)).toHaveLength(1);
});

test('add-owed form has no scroll area of its own either', async () => {
  const r = await host(<AddOwedSheet visible onClose={() => {}} />);
  expect(r.root.findAllByType(ScrollView)).toHaveLength(1);
});

test('manual-entry choices are LumeChips, so the selected one shows a check (readable in dark mode)', async () => {
  const r = await host(<ManualEntryModal visible onClose={() => {}} />);
  const selected = r.root.findAllByType(LumeChip).filter(ch => ch.props.selected).map(ch => ch.props.label);
  expect(selected).toEqual(expect.arrayContaining(['Expense', 'Today']));
});
