const { withAndroidManifest } = require('@expo/config-plugins');

// react-native-android-notification-listener ships allowBackup=false in its
// library manifest, which clashes with the app's default allowBackup=true and
// fails the manifest merger. Set the app to false (no cloud backup of financial data), keep tools:replace.
module.exports = function withAllowBackupReplace(config) {
  return withAndroidManifest(config, (config) => {
    const app = config.modResults.manifest.application?.[0];
    if (app) {
      app.$['android:allowBackup'] = 'false';
      app.$['tools:replace'] = 'android:allowBackup';
    }
    return config;
  });
};
