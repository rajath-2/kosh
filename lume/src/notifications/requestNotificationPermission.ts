import { PermissionsAndroid } from 'react-native';

// Platform runtime prompt: notifee.requestPermission() returned without showing the dialog on a real Android 17 device.
export const requestNotificationPermission = async (): Promise<boolean> =>
  (await PermissionsAndroid.request(PermissionsAndroid.PERMISSIONS.POST_NOTIFICATIONS)) === PermissionsAndroid.RESULTS.GRANTED;
