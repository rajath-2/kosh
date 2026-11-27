import { PermissionsAndroid } from 'react-native';
import { checkSmsPermissionAsync } from 'expo-sms-listener';
import { hasNotificationAccess } from '@/capture/NotificationListener';

const ok = (p: Promise<boolean>) => p.catch(() => false); // a failed check shows as "not granted", never blocks the rest

/** Current grant state, so onboarding shows ✓ for permissions granted earlier or in system settings. */
export async function readPermissions(): Promise<{ notificationAccess: boolean; sms: boolean; postNotifications: boolean }> {
  const [notificationAccess, sms, postNotifications] = await Promise.all([
    ok(hasNotificationAccess()),
    ok(checkSmsPermissionAsync().then(r => r.granted)),
    ok(PermissionsAndroid.check(PermissionsAndroid.PERMISSIONS.POST_NOTIFICATIONS)),
  ]);
  return { notificationAccess, sms, postNotifications };
}
