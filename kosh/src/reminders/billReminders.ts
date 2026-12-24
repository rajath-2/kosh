import notifee, { AndroidImportance, AndroidVisibility, TriggerType } from 'react-native-notify-kit';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { Q, type Database } from '@nozbe/watermelondb';
import { database as defaultDatabase } from '@/db';
import type Transaction from '@/db/models/Transaction';
import { getSystemKeyById } from '@/budgets/BudgetService';
import { formatINR } from '@/format/currency';
import { monthRange } from '@/lib/month';
import { recurringPayments, trendMonths, type Recurring } from '@/trends/TrendsService';

const KEY = 'billReminders';
const CHANNEL_ID = 'bills';
const PREFIX = 'bill-';
const HOUR = 9;

export const areBillRemindersOn = async () => (await AsyncStorage.getItem(KEY)) !== 'false';
export async function setBillRemindersOn(on: boolean, db: Database = defaultDatabase): Promise<void> {
  await AsyncStorage.setItem(KEY, String(on));
  await scheduleBillReminders(db);
}

/** One reminder per repeat payment, at 9 am the day before the same day of the month after it was last paid. */
export function remindersFor(items: Recurring[], now: Date): { key: string; name: string; amount: number; due: Date; at: Date }[] {
  return items.map(r => {
    const y = r.last.getFullYear(), m = r.last.getMonth() + 1;
    const due = new Date(y, m, Math.min(r.last.getDate(), new Date(y, m + 1, 0).getDate())); // paid on the 31st: due on the 30th in a short month
    return { key: r.key, name: r.sample, amount: r.amount, due, at: new Date(due.getFullYear(), due.getMonth(), due.getDate() - 1, HOUR) };
  }).filter(r => r.at > now); // past: already missed, or no longer paid
}

/** Replaces every scheduled reminder with the current set. Never throws: it runs after captures and on app start. */
export async function scheduleBillReminders(db: Database = defaultDatabase, now = new Date()): Promise<void> {
  try {
    const old = (await notifee.getTriggerNotificationIds()).filter(id => id.startsWith(PREFIX));
    if (old.length) await notifee.cancelTriggerNotifications(old);
    if (!(await areBillRemindersOn())) return;
    const txns = await db.get<Transaction>('transactions').query(Q.where('occurred_at', Q.gte(monthRange(trendMonths(now)[0]).start))).fetch();
    const due = remindersFor(recurringPayments(txns, await getSystemKeyById(db)), now);
    if (!due.length) return;
    await notifee.createChannel({ id: CHANNEL_ID, name: 'Bill reminders', importance: AndroidImportance.DEFAULT });
    for (const r of due) {
      await notifee.createTriggerNotification({
        id: PREFIX + r.key,
        title: `${r.name} is usually paid tomorrow`,
        body: `About ${formatINR(r.amount).replace(/\.00$/, '')}`,
        android: { channelId: CHANNEL_ID, visibility: AndroidVisibility.PRIVATE, pressAction: { id: 'default' } },
      }, { type: TriggerType.TIMESTAMP, timestamp: r.at.getTime() });
    }
  } catch (e) { console.error('bill reminders failed', e); }
}
