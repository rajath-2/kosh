import React from 'react';
import { Text } from 'react-native';
import renderer, { act } from 'react-test-renderer';
import { makeTestDb } from '@/test/db';
import { createOwnAccount } from '@/accounts/OwnAccountService';
import { inSpendMonth } from '@/budgets/BudgetService';
import { monthKey, shiftMonth } from '@/lib/month';
import { monthlySpend } from '@/totals/totals';
import type Category from '@/db/models/Category';
import type Transaction from '@/db/models/Transaction';
import { AccountCard } from '../AccountCard';
import { RefundSheet } from '../RefundSheet';

let mockDb: any;
jest.mock('@/db/provider', () => ({ useDatabase: () => mockDb }));
jest.mock('@expo/vector-icons', () => { const { Text } = require('react-native'); return { MaterialIcons: Text }; });
jest.mock('react-native-haptic-feedback', () => ({ trigger: () => {} }));
jest.mock('react-native-worklets', () => require('react-native-worklets/lib/module/mock'));
jest.mock('react-native-reanimated', () => require('react-native-reanimated/mock'));
jest.mock('../BlurSheet', () => ({ BlurSheet: ({ visible, children }: any) => (visible ? children : null) }));

const settle = () => act(async () => { await new Promise(r => setTimeout(r, 50)); });
const texts = (r: renderer.ReactTestRenderer) => r.root.findAllByType(Text).map(t => [t.props.children].flat(9).join(''));
const press = async (r: renderer.ReactTestRenderer, label: string) => {
  const hit = r.root.findAll(n => typeof n.props.onPress === 'function' && n.findAllByType(Text).some(t => [t.props.children].flat().join('') === label));
  await act(async () => { hit[hit.length - 1].props.onPress(); });
  await settle();
};

test('friends pay back a payment of last month through a UPI app: asked for the account, then taken off that month', async () => {
  const db = mockDb = await makeTestDb();
  const cats = await db.get<Category>('categories').query().fetch();
  const food = cats.find(c => c.name === 'Food')!.id, received = cats.find(c => c.systemKey === 'money_received')!.id;
  const keys = Object.fromEntries(cats.map(c => [c.id, c.systemKey ?? undefined]));
  const acc = await createOwnAccount({ label: 'Main', type: 'bank', openingBalance: 1_000_000 }, db);
  await db.write(() => acc.update(x => { (x._raw as unknown as Record<string, number>).created_at = Date.now() - 90 * 864e5; })); // added before these payments
  const backAt = new Date(Date.now() - 3600_000), month = monthKey(backAt), last = shiftMonth(month, -1);
  const [y, m] = last.split('-').map(Number);
  const mk = (o: Partial<Transaction>) => db.write(() => db.get<Transaction>('transactions').create(t => {
    Object.assign(t, { rawCaptureText: 'x', captureChannel: 'sms', sourcePackage: 'p', status: 'categorized', ...o });
  }));
  await mk({ amount: 300_000, direction: 'debit', merchantRaw: 'Cafe', categoryId: food, occurredAt: new Date(y, m - 1, 28, 21) });
  const back = (name: string) => mk({ amount: 50_000, direction: 'credit', merchantRaw: name, categoryId: received, captureChannel: 'notification', occurredAt: backAt });
  const a = await back('Asha'), b = await back('Ravi');

  let r!: renderer.ReactTestRenderer;
  await act(async () => { r = renderer.create(<AccountCard accounts={[acc]} />); });
  await settle();
  expect(texts(r).join(' ')).toMatch(/₹500 from (Asha|Ravi).*1 more after this/);
  await press(r, 'Main');
  expect(acc.currentBalance).toBe(1_050_000);
  await press(r, 'None of these');
  expect(acc.currentBalance).toBe(1_050_000);
  expect(r.toJSON()).toBeNull();

  for (const t of [a, b]) {
    await act(async () => { r = renderer.create(<RefundSheet txn={t} onClose={() => {}} />); });
    await settle();
    await press(r, 'Cafe');
  }
  const spend = async (k: string) => monthlySpend(await db.get<Transaction>('transactions').query(inSpendMonth(k)).fetch(), k, keys);
  expect([await spend(last), await spend(month)]).toEqual([200_000, 0]);
});
