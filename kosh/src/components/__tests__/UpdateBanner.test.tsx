import type renderer from 'react-test-renderer';

jest.mock('@expo/vector-icons', () => { const { Text } = require('react-native'); return { MaterialIcons: Text }; });
const mockPush = jest.fn();
jest.mock('expo-router', () => ({ useRouter: () => ({ push: mockPush }) }));
jest.mock('expo-file-system', () => ({}));
jest.mock('expo', () => ({ requireOptionalNativeModule: () => null }));
jest.mock('@/update/updateCheck', () => ({ runScheduledCheck: jest.fn(), dismissUpdate: jest.fn(async () => {}), checkForUpdate: jest.fn() }));

import type { UpdateBanner as UB } from '../UpdateBanner';
import type * as Check from '@/update/updateCheck';

const texts = (r: renderer.ReactTestRenderer) => r.root.findAllByType(Text as never).map(t => [t.props.children].flat().join(''));
const rel = { version: '1.0.8', apkUrl: 'u', apkSize: 1 };

// Fresh modules per test: the scheduled check is once per app session (module state).
// React and the renderer are re-required too, so the component and renderer share one React copy.
let UpdateBanner: typeof UB, check: jest.Mocked<typeof Check>, act: typeof renderer.act, create: typeof renderer.create, Text: unknown, h: (t: unknown) => React.ReactElement;
beforeEach(() => {
  jest.resetModules(); jest.clearAllMocks();
  const R = require('react'), TR = require('react-test-renderer');
  ({ act, create } = TR); Text = require('react-native').Text; h = t => R.createElement(t);
  UpdateBanner = require('../UpdateBanner').UpdateBanner;
  check = require('@/update/updateCheck');
});

test('banner shows a found update, opens Settings, and hides on dismiss', async () => {
  check.runScheduledCheck.mockResolvedValue(rel);
  let r!: renderer.ReactTestRenderer;
  await act(async () => { r = create(h(UpdateBanner)); });
  expect(texts(r)).toContain('Kosh 1.0.8 is available');
  await act(async () => { r.root.find(n => n.props.accessibilityLabel === 'Open update in Settings').props.onPress(); });
  expect(mockPush).toHaveBeenCalledWith('/settings');
  await act(async () => { r.root.find(n => n.props.accessibilityLabel === 'Dismiss update').props.onPress(); });
  expect(check.dismissUpdate).toHaveBeenCalledWith('1.0.8');
  expect(r.toJSON()).toBeNull();
});

test('banner renders nothing when there is no update', async () => {
  check.runScheduledCheck.mockResolvedValue(null);
  let r!: renderer.ReactTestRenderer;
  await act(async () => { r = create(h(UpdateBanner)); });
  expect(r.toJSON()).toBeNull();
});

test('an update found while Home remounts (e.g. after a backup restore) still shows, and the check runs once', async () => {
  let resolve!: (v: typeof rel) => void;
  check.runScheduledCheck.mockReturnValue(new Promise(res => { resolve = res; }));
  let first!: renderer.ReactTestRenderer;
  await act(async () => { first = create(h(UpdateBanner)); });
  await act(async () => { first.unmount(); });
  let second!: renderer.ReactTestRenderer;
  await act(async () => { second = create(h(UpdateBanner)); });
  await act(async () => { resolve(rel); });
  expect(texts(second)).toContain('Kosh 1.0.8 is available');
  expect(check.runScheduledCheck).toHaveBeenCalledTimes(1);
});

test('Open and Dismiss are sibling buttons so TalkBack reaches each one', async () => {
  check.runScheduledCheck.mockResolvedValue(rel);
  let r!: renderer.ReactTestRenderer;
  await act(async () => { r = create(h(UpdateBanner)); });
  const isBtn = (n: renderer.ReactTestInstance) => typeof n.type !== 'string' && n.props.accessibilityRole === 'button';
  const open = r.root.find(n => isBtn(n) && n.props.accessibilityLabel === 'Open update in Settings');
  expect(open.findAll(n => isBtn(n) && n.props.accessibilityLabel === 'Dismiss update')).toHaveLength(0);
});
