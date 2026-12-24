declare const __dirname: string; // jest runs under node
const manifest = () => require('fs').readFileSync(`${__dirname}/../../../android/app/src/main/AndroidManifest.xml`, 'utf8') as string;

// The library's BootUpReceiver calls startForegroundService() on its NotificationListenerService, which never calls
// startForeground() — Android then kills Kosh with an ANR on boot. The system binds notification listeners itself.
test('notification-listener library boot receiver is removed from the merged manifest', () => {
  expect(manifest()).toMatch(/<receiver[^>]*android:name="com\.lesimoes\.androidnotificationlistener\.BootUpReceiver"[^>]*tools:node="remove"/);
});

// It is a dataSync service: Android 15+ allows 6 hours a day, then crashes the app. The receiver captures SMS without it.
test('the SMS keep-alive service is removed from the merged manifest', () => {
  expect(manifest()).toMatch(/<service[^>]*android:name="expo\.modules\.smslistener\.SmsListenerForegroundService"[^>]*tools:node="remove"/);
});
