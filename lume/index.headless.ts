import { AppRegistry } from 'react-native';
import { RNAndroidNotificationListenerHeadlessJsName } from 'react-native-android-notification-listener';
import { handleNotification } from './src/capture/NotificationListener';
import notifee from 'react-native-notify-kit';
import { handleNotificationEvent } from './src/notifications/notificationEvents';
import { handleSms } from './src/capture/SMSListener';

// Task name must match the library's native HeadlessJsTaskService ("RNAndroidNotificationListenerHeadlessJs")
AppRegistry.registerHeadlessTask(RNAndroidNotificationListenerHeadlessJsName, () => handleNotification);

// Task name from expo-sms-listener README; payload { originatingAddress, body, timestamp }
AppRegistry.registerHeadlessTask('ExpoSmsListenerBackground', () => handleSms);

// Action-button presses while the app is backgrounded/killed; must be registered at module level.
notifee.onBackgroundEvent(handleNotificationEvent);
