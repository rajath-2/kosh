import notifee from 'react-native-notify-kit';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { budgetTotals, budgetLevel, computeSpent, budgetProgress, budgetFor, setBudget, getMonthlyBudgetTotals } from '../BudgetService';
import { checkOverspend } from '../OverspendNotifier';
import { monthRange } from '@/lib/month';
import { makeTestDb } from '@/test/db';
import type Transaction from '@/db/models/Transaction';
import type Category from '@/db/models/Category';

beforeEach(async () => { await AsyncStorage.clear(); jest.clearAllMocks(); });

test('spent = categorized debits only, in month', () => {
  const t = (o: any) => ({ categoryId: 'food', direction: 'debit', amount: 1250000, status: 'categorized', billSplitId: null, occurredAt: new Date(2026, 7, 5), ...o });
  const txns = [t({}), t({ amount: 300000, status: 'needs_review' }), t({ direction: 'credit' }),
    t({ occurredAt: new Date(2026, 6, 20) }), t({ billSplitId: 'bs1' })];
  expect(computeSpent(txns, 'food', '2026-08')).toBe(1250000);
});

test('progress clamps and flags overspend', () => {
  expect(budgetProgress(1250000, 1500000)).toEqual({ pct: 83, over: false });
  expect(budgetProgress(1600000, 1500000)).toEqual({ pct: 100, over: true });
  expect(budgetProgress(0, 0)).toEqual({ pct: 0, over: false });
});

test('budget falls back to latest at or before month', () => {
  const b = [{ categoryId: 'f', month: '2026-05', amount: 1 }, { categoryId: 'f', month: '2026-07', amount: 2 }];
  expect(budgetFor(b, 'f', '2026-06')).toBe(1);
  expect(budgetFor(b, 'f', '2026-09')).toBe(2);
  expect(budgetFor(b, 'f', '2026-04')).toBeNull();
});

test('alerts once per threshold per category per month', async () => {
  const db = await makeTestDb();
  const food = (await db.get<Category>('categories').query().fetch()).find(c => c.name === 'Food')!;
  await setBudget(food.id, '2026-08', 100000, db);
  expect((await getMonthlyBudgetTotals('2026-09', db))[food.id].budget).toBe(100000);
  const add = (amount: number) => db.write(() => db.get<Transaction>('transactions').create(t => {
    t.rawCaptureText = 'x'; t.captureChannel = 'manual_entry'; t.sourcePackage = 'm'; t.amount = amount; t.direction = 'debit';
    t.merchantRaw = 'Zomato'; t.categoryId = food.id; t.status = 'categorized'; t.confidence = 1; t.occurredAt = new Date(2026, 7, 5);
  }));
  const fires = () => (notifee.displayNotification as jest.Mock).mock.calls.length;
  await checkOverspend((await add(50000)).id, db); expect(fires()).toBe(0);
  await checkOverspend((await add(40000)).id, db); expect(fires()).toBe(1); // 90% -> 85 threshold
  await checkOverspend((await add(1000)).id, db); expect(fires()).toBe(1); // deduped
  await checkOverspend((await add(20000)).id, db); expect(fires()).toBe(2); // 111% -> 100 threshold
  await checkOverspend((await add(20000)).id, db); expect(fires()).toBe(2);
});

test('budgetLevel boundaries on raw values', () => {
  expect(budgetLevel(849, 1000)).toBe('ok');
  expect(budgetLevel(850, 1000)).toBe('warning');
  expect(budgetLevel(1000, 1000)).toBe('warning');
  expect(budgetLevel(1001, 1000)).toBe('over');
  expect(budgetLevel(5, 0)).toBe('ok');
});

test('monthRange includes 23:30 on the last day, excludes next month', () => {
  const { start, end } = monthRange('2026-08');
  expect(new Date(2026, 7, 31, 23, 30).getTime()).toBeGreaterThanOrEqual(start);
  expect(new Date(2026, 7, 31, 23, 30).getTime()).toBeLessThanOrEqual(end);
  expect(new Date(2026, 8, 1).getTime()).toBeGreaterThan(end);
  expect(new Date(2026, 6, 31, 23, 59).getTime()).toBeLessThan(start);
});

test('failed notification does not consume the dedupe key', async () => {
  const db = await makeTestDb();
  const food = (await db.get<Category>('categories').query().fetch()).find(c => c.name === 'Food')!;
  await setBudget(food.id, '2026-08', 100000, db);
  const t = await db.write(() => db.get<Transaction>('transactions').create(t => {
    t.rawCaptureText = 'x'; t.captureChannel = 'manual_entry'; t.sourcePackage = 'm'; t.amount = 120000; t.direction = 'debit';
    t.merchantRaw = 'Zomato'; t.categoryId = food.id; t.status = 'categorized'; t.confidence = 1; t.occurredAt = new Date(2026, 7, 31, 23, 30);
  }));
  jest.spyOn(console, 'error').mockImplementation(() => {});
  (notifee.displayNotification as jest.Mock).mockRejectedValueOnce(new Error('boom'));
  await checkOverspend(t.id, db);
  await checkOverspend(t.id, db);
  expect(notifee.displayNotification).toHaveBeenCalledTimes(2);
  await checkOverspend(t.id, db);
  expect(notifee.displayNotification).toHaveBeenCalledTimes(2);  expect((notifee.displayNotification as jest.Mock).mock.calls[1][0].android.visibility).toBe(0); // PRIVATE: hidden on secure lockscreen
});

test('budgetTotals: only categories with a budget in force; level uses single WARN_RATIO', () => {
  const t = (o: any) => ({ categoryId: 'food', direction: 'debit', amount: 85, status: 'categorized', billSplitId: null, occurredAt: new Date(2026, 7, 5), ...o });
  const out = budgetTotals([t({})], ['food', 'rent'], [{ categoryId: 'food', month: '2026-08', amount: 100 }] as any, '2026-08', {});
  expect(out).toEqual({ food: { spent: 85, budget: 100 } });
  expect(budgetLevel(85, 100)).toBe('warning');
  expect(budgetLevel(84, 100)).toBe('ok');
});

test('raising a budget that was already exceeded alerts again when the new one is', async () => {
  const db = await makeTestDb();
  const food = (await db.get<Category>('categories').query().fetch()).find(c => c.name === 'Food')!;
  const add = (amount: number) => db.write(() => db.get<Transaction>('transactions').create(t => {
    t.rawCaptureText = 'x'; t.captureChannel = 'manual_entry'; t.sourcePackage = 'm'; t.amount = amount; t.direction = 'debit';
    t.merchantRaw = 'Zomato'; t.categoryId = food.id; t.status = 'categorized'; t.confidence = 1; t.occurredAt = new Date(2026, 7, 5);
  }));
  await setBudget(food.id, '2026-08', 100000, db);
  await checkOverspend((await add(110000)).id, db);
  await setBudget(food.id, '2026-08', 200000, db);
  const n = (notifee.displayNotification as jest.Mock).mock.calls.length;
  await checkOverspend((await add(100000)).id, db);
  expect((notifee.displayNotification as jest.Mock).mock.calls.length).toBe(n + 1);
});
