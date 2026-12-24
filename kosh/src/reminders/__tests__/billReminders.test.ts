import notifee from 'react-native-notify-kit';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { makeTestDb } from '@/test/db';
import type Category from '@/db/models/Category';
import type Transaction from '@/db/models/Transaction';
import { remindersFor, scheduleBillReminders, setBillRemindersOn } from '../billReminders';

const item = (last: Date) => ({ key: 'rent', sample: 'Rent', amount: 100, months: 3, last });
beforeEach(async () => { await AsyncStorage.clear(); jest.clearAllMocks(); });

test('the day before next month\'s date; a 31st falls back to the last day; past ones are dropped', () => {
  const now = new Date(2026, 0, 31, 12);
  const [r] = remindersFor([item(now)], now);
  expect([r.due, r.at]).toEqual([new Date(2026, 1, 28), new Date(2026, 1, 27, 9)]);
  expect(remindersFor([item(new Date(2025, 11, 5))], now)).toEqual([]);
});

test('schedules repeat payments, replaces old reminders, and off clears them', async () => {
  const db = await makeTestDb();
  const bills = (await db.get<Category>('categories').query().fetch()).find(c => c.name === 'Bills')!;
  const now = new Date(2026, 6, 10);
  for (const m of [4, 5, 6]) await db.write(() => db.get<Transaction>('transactions').create(t => {
    Object.assign(t, { rawCaptureText: 'x', captureChannel: 'sms', sourcePackage: 'p', amount: 1500000, direction: 'debit', merchantRaw: 'Landlord', categoryId: bills.id, status: 'categorized', occurredAt: new Date(2026, m, 5) });
  }));
  (notifee.getTriggerNotificationIds as jest.Mock).mockResolvedValue(['bill-old', 'other']);
  await scheduleBillReminders(db, now);
  expect(notifee.cancelTriggerNotifications).toHaveBeenCalledWith(['bill-old']);
  expect(notifee.createTriggerNotification).toHaveBeenCalledTimes(1);
  expect((notifee.createTriggerNotification as jest.Mock).mock.calls[0][1].timestamp).toBe(new Date(2026, 7, 4, 9).getTime());
  (notifee.createTriggerNotification as jest.Mock).mockClear();
  await setBillRemindersOn(false, db);
  expect(notifee.createTriggerNotification).not.toHaveBeenCalled();
});
