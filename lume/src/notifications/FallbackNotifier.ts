import notifee, { AndroidImportance, AndroidVisibility } from 'react-native-notify-kit';
import { Database, Q } from '@nozbe/watermelondb';
import Transaction from '@/db/models/Transaction';
import Category from '@/db/models/Category';
import { shouldShowFallback, rankTopCategories, fallbackChoices, catActionId, CUSTOM_ACTION } from './fallbackLogic';

export { shouldShowFallback };
const CHANNEL_ID = 'fallback';

export async function getTopCategories(db: Database) {
  const cats = await db.collections.get<Category>('categories').query().fetch();
  const txns = await db.collections.get<Transaction>('transactions').query(Q.where('status', 'categorized')).fetch();
  return rankTopCategories(cats, txns.map(t => t.categoryId));
}

export async function maybeShowFallback(transaction: Transaction, db: Database, guess: { id: string; name: string } | null = null): Promise<void> {
  if (!shouldShowFallback(transaction)) return;
  const top = fallbackChoices(guess, await getTopCategories(db));
  await notifee.createChannel({ id: CHANNEL_ID, name: 'Categorize transactions', importance: AndroidImportance.HIGH });
  await notifee.displayNotification({
    id: `fallback-${transaction.id}`,
    title: 'Categorize transaction',
    body: `₹${(transaction.amount / 100).toFixed(2)} • ${transaction.merchantRaw}`,
    data: { transactionId: transaction.id },
    android: {
      channelId: CHANNEL_ID,
      // Amount/merchant hidden on a secure lockscreen (notify-kit has no publicVersion; Android shows "Contents hidden").
      visibility: AndroidVisibility.PRIVATE,
      pressAction: { id: 'default' },
      actions: [
        ...top.map(c => ({ title: c.name, pressAction: { id: catActionId(c.id) } })),
        { title: 'Custom…', pressAction: { id: CUSTOM_ACTION }, input: { placeholder: 'Type category' } },
      ],
    },
  });
}

export const cancelFallback = (transactionId: string) => notifee.cancelNotification(`fallback-${transactionId}`);
