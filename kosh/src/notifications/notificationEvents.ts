import notifee, { Event, EventType } from 'react-native-notify-kit';
import { database } from '@/db';
import { requestOpen } from './openRequest';
import { onActionPress } from './notificationHandler';

// Shared by the headless (background) and foreground registrations.
export async function handleNotificationEvent({ type, detail }: Event): Promise<void> {
  const { notification, pressAction, input } = detail;
  const txnId = notification?.data?.transactionId;
  if (type === EventType.PRESS && typeof txnId === 'string') return requestOpen(txnId);
  if (type !== EventType.ACTION_PRESS) return;
  if (!notification?.id || typeof txnId !== 'string' || !pressAction) return;
  try {
    if ((await onActionPress(database, txnId, pressAction.id, input)) !== 'invalid') await notifee.cancelNotification(notification.id);
  } catch (e) { console.error('notification action failed', e); }
}
