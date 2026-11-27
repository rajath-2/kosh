declare const __dirname: string; // jest runs under node
const read = (p: string) => require('fs').readFileSync(`${__dirname}/../../../${p}`, 'utf8') as string;

// expo-system-ui ships a "light" default that locks the whole app to light mode, so useColorScheme never reports dark.
test('app follows the system light/dark setting (native resource and app config agree)', () => {
  expect(read('android/app/src/main/res/values/strings.xml')).toMatch(/<string name="expo_system_ui_user_interface_style"[^>]*>automatic<\/string>/);
  expect(JSON.parse(read('app.json')).expo.userInterfaceStyle).toBe('automatic');
});
