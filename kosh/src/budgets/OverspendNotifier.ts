import notifee, { AndroidImportance, AndroidVisibility } from 'react-native-notify-kit';
import AsyncStorage from '@react-native-async-storage/async-storage';
import type { Database } from '@nozbe/watermelondb';
import { database as defaultDatabase } from '@/db';
import type Transaction from '@/db/models/Transaction';
import type Category from '@/db/models/Category';
import { monthKey } from '@/lib/month';
import { WARN_RATIO, budgetLevel, getMonthlyBudgetTotals } from './BudgetService';
import { formatINR } from '@/format/currency';

const CHANNEL_ID = 'budget';
const WARN_PCT = Math.round(WARN_RATIO * 100);
export const THRESHOLDS = [WARN_PCT, 100]; // % of budget — derived from the bar-color threshold

/**
 * After a row becomes categorized: alert once per category+month+budget amount per threshold crossed.
 * Only the highest newly crossed threshold notifies; all crossed ones are recorded.
 * Never throws — it must not break the write that triggered it.
 */
export async function checkOverspend(transactionId: string, db: Database = defaultDatabase): Promise<void> {
  try {
    const txn = await db.get<Transaction>('transactions').find(transactionId);
    if (txn.status !== 'categorized' || txn.direction !== 'debit') return;
    const month = monthKey(txn.occurredAt);
    const t = (await getMonthlyBudgetTotals(month, db))[txn.categoryId];
    if (!t) return;
    const level = budgetLevel(t.spent, t.budget);
    if (level === 'ok') return;
    const fire = level === 'over' ? 100 : WARN_PCT;
    const keyOf = (th: number) => `overspend-${month}-${txn.categoryId}-${t.budget}-${th}`; // a changed budget alerts afresh
    if (await AsyncStorage.getItem(keyOf(fire))) return;
    const name = (await db.get<Category>('categories').find(txn.categoryId)).name;
    await notifee.createChannel({ id: CHANNEL_ID, name: 'Budget alerts', importance: AndroidImportance.HIGH });
    await notifee.displayNotification({
      id: `overspend-${month}-${txn.categoryId}`,
      title: fire >= 100 ? `${name} budget exceeded` : `${name} budget at ${Math.floor((t.spent / t.budget) * 100)}%`,
      body: fire >= 100 ? `${formatINR(t.spent - t.budget)} over (${formatINR(t.spent)} of ${formatINR(t.budget)})` : `${formatINR(t.spent)} of ${formatINR(t.budget)} spent`,
      // Spend amounts hidden on a secure lockscreen (notify-kit has no publicVersion; Android shows "Contents hidden").
      android: { channelId: CHANNEL_ID, visibility: AndroidVisibility.PRIVATE, pressAction: { id: 'default' } },
    });
    // Marked only after a successful send; crossing 100% also covers the 85% alert.
    for (const th of THRESHOLDS.filter(x => x <= fire)) await AsyncStorage.setItem(keyOf(th), '1');
  } catch (e) { console.error('overspend check failed', e); }
}
