import { PermissionsAndroid } from 'react-native';
import { readPermissions } from '../permissions';
import { hasNotificationAccess } from '@/capture/NotificationListener';
import { checkSmsPermissionAsync } from 'expo-sms-listener';

jest.mock('@/capture/NotificationListener', () => ({ hasNotificationAccess: jest.fn() }));
jest.mock('expo-sms-listener', () => ({ checkSmsPermissionAsync: jest.fn() }));

test('reads all three permissions so already-granted ones show as granted', async () => {
  (hasNotificationAccess as jest.Mock).mockResolvedValue(true);
  (checkSmsPermissionAsync as jest.Mock).mockResolvedValue({ granted: false });
  jest.spyOn(PermissionsAndroid, 'check').mockResolvedValue(true);
  expect(await readPermissions()).toEqual({ notificationAccess: true, sms: false, postNotifications: true });
});

test('one failing check reads as not granted without hiding the others', async () => {
  (hasNotificationAccess as jest.Mock).mockRejectedValue(new Error('native'));
  (checkSmsPermissionAsync as jest.Mock).mockResolvedValue({ granted: true });
  jest.spyOn(PermissionsAndroid, 'check').mockResolvedValue(true);
  expect(await readPermissions()).toEqual({ notificationAccess: false, sms: true, postNotifications: true });
});
