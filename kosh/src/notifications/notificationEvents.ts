import notifee, { Event, EventType } from 'react-native-notify-kit';
import { database } from '@/db';
import { onActionPress } from './notificationHandler';

// Shared by the headless (background) and foreground registrations.
export async function handleNotificationEvent({ type, detail }: Event): Promise<void> {
  if (type !== EventType.ACTION_PRESS) return;
  const { notification, pressAction, input } = detail;
  const txnId = notification?.data?.transactionId;
  if (!notification?.id || typeof txnId !== 'string' || !pressAction) return;
  try {
    if ((await onActionPress(database, txnId, pressAction.id, input)) !== 'invalid') await notifee.cancelNotification(notification.id);
  } catch (e) { console.error('notification action failed', e); }
}
