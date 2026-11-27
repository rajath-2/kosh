import React from 'react';
import { Text } from 'react-native';
import renderer, { act } from 'react-test-renderer';
import { SpendDonut } from '../SpendDonut';
import { BudgetBars } from '../BudgetBars';
import { Circle } from 'react-native-svg';

jest.mock('react-native-worklets', () => require('react-native-worklets/lib/module/mock'));
jest.mock('react-native-reanimated', () => require('react-native-reanimated/mock'));
jest.mock('@expo/vector-icons', () => { const { Text } = require('react-native'); return { MaterialIcons: Text }; });
jest.mock('expo-router', () => ({ useRouter: () => ({ navigate: () => {} }) }));

const texts = (r: renderer.ReactTestRenderer) => r.root.findAllByType(Text).map(t => [t.props.children].flat().join(''));

test('tapping the donut centre flips between month spending and total balance', async () => {
  let r!: renderer.ReactTestRenderer;
  await act(async () => { r = renderer.create(<SpendDonut slices={[]} totalSpent={134900} remaining={null} balance={1000000} />); });
  expect(texts(r)).toEqual(expect.arrayContaining(['₹1,349', expect.stringContaining('SPENT')]));
  const centre = () => r.root.find(n => typeof n.props.onPress === 'function' && /Shows/.test(n.props.accessibilityHint ?? '') && typeof n.type !== 'string');
  expect(centre().props.accessibilityHint).toMatch(/balance/i);
  await act(async () => { centre().props.onPress(); });
  expect(texts(r)).toEqual(expect.arrayContaining(['₹10,000', expect.stringContaining('BALANCE')]));
  await act(async () => { centre().props.onPress(); });
  expect(texts(r)).toEqual(expect.arrayContaining([expect.stringContaining('SPENT')]));
});

test('without accounts the donut is not tappable', async () => {
  let r!: renderer.ReactTestRenderer;
  await act(async () => { r = renderer.create(<SpendDonut slices={[]} totalSpent={0} remaining={null} />); });
  expect(r.root.findAll(n => typeof n.props.onPress === 'function')).toHaveLength(0);
});

test('Category Budgets heading and bars appear only once a budget exists', async () => {
  const cats: any[] = [{ id: 'f', name: 'Food', systemKey: null }];
  let r!: renderer.ReactTestRenderer;
  await act(async () => { r = renderer.create(<BudgetBars categories={cats} totals={{}} />); });
  expect(r.toJSON()).toBeNull();
  await act(async () => { r.update(<BudgetBars categories={cats} totals={{ f: { spent: 1000, budget: 5000 } }} />); });
  expect(texts(r)).toContain('Category Budgets');
});

test('flipped, the ring shows today\'s balance as a share of this month\'s peak, and names the peak', async () => {
  const sl = (key: string, pct: number, colorIndex: number) => ({ key, label: key, amount: 1, pct, colorIndex });
  let r!: renderer.ReactTestRenderer;
  await act(async () => { r = renderer.create(<SpendDonut slices={[sl('food', .6, 0), sl('bills', .4, 1)]} totalSpent={100} remaining={null} balance={2000000} balancePeak={3000000} />); });
  const arcs = () => r.root.findAllByType(Circle).filter(c => c.props.testID);
  expect(arcs().map(c => c.props.testID)).toEqual(['slice-food', 'slice-bills']);
  await act(async () => { r.root.find(n => typeof n.props.onPress === 'function' && typeof n.type !== 'string').props.onPress(); });
  expect(arcs().map(c => c.props.testID)).toEqual(['balance-of-peak']);
  const [dash, gap] = String(arcs()[0].props.strokeDasharray).split(' ').map(Number);
  expect(dash / (dash + gap)).toBeCloseTo(2 / 3 - 12 / (dash + gap), 2); // 2/3 of the circle, minus the round-cap allowance
  expect(texts(r)).toEqual(expect.arrayContaining(['₹20,000', expect.stringMatching(/PEAK ₹30,000/)]));
});
