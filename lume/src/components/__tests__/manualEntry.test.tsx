import React from 'react';
import renderer, { act } from 'react-test-renderer';
import { SheetHostProvider } from '../sheet/SheetHost';
import { ManualEntryModal } from '../ManualEntryModal';
import { LumeChip } from '../LumeChip';
import { LumeButton } from '../LumeButton';
import { createManualEntry } from '@/manual/ManualEntryService';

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
jest.mock('react-native-haptic-feedback', () => ({ trigger: () => {} }));
jest.mock('@/hooks/useCategories', () => ({ useCategories: () => ({ categories: [], pickable: [{ id: 'food', name: 'Food' }] }) }));
let mockAccounts: any[] = [];
jest.mock('@/hooks/useOwnAccounts', () => ({ useOwnAccounts: () => mockAccounts }));
jest.mock('@/manual/ManualEntryService', () => ({ createManualEntry: jest.fn(async () => {}) }));

test('merchant is optional: a blank one saves the entry titled with its category', async () => {
  let r!: renderer.ReactTestRenderer;
  await act(async () => { r = renderer.create(<SheetHostProvider><ManualEntryModal visible onClose={() => {}} /></SheetHostProvider>); });
  const amount = r.root.find(n => n.props.label === 'Amount (₹)' && n.props.onChangeText);
  await act(async () => { amount.props.onChangeText('120'); });
  await act(async () => { r.root.findAllByType(LumeChip).find(ch => ch.props.label === 'Food')!.props.onPress(); });
  const save = r.root.findAllByType(LumeButton).find(b => b.props.label === 'Save')!;
  expect(save.props.disabled).toBe(false);
  await act(async () => { await save.props.onPress(); });
  expect(createManualEntry).toHaveBeenCalledWith(expect.objectContaining({ amountPaise: 12000, merchant: 'Food' }));
});

test('with exactly one account it is pre-selected, and can be tapped off for a cash spend', async () => {
  mockAccounts = [{ id: 'k', label: 'Kotak 1234' }];
  let r!: renderer.ReactTestRenderer;
  await act(async () => { r = renderer.create(<SheetHostProvider><ManualEntryModal visible onClose={() => {}} /></SheetHostProvider>); });
  const kotak = () => r.root.findAllByType(LumeChip).find(ch => ch.props.label === 'Kotak 1234')!;
  expect(kotak().props.selected).toBe(true);
  await act(async () => { kotak().props.onPress(); });
  expect(kotak().props.selected).toBe(false); // stays off: the default never re-applies over the user's choice
  mockAccounts = [];
});
