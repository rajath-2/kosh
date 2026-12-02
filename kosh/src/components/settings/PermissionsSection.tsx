import { useCallback, useEffect, useState } from 'react';
import { AppState, Linking, Switch, Text, View } from 'react-native';
import notifee from 'react-native-notify-kit';
import { checkSmsPermissionAsync } from 'expo-sms-listener';
import { useKoshTheme } from '@/theme/theme';
import { typography } from '@/theme/tokens';
import { hasNotificationAccess, openNotificationSettings } from '@/capture/NotificationListener';
import { enableSmsCapture } from '@/capture/enableSmsCapture';
import { requestNotificationPermission } from '@/notifications/requestNotificationPermission';
import { Section, styles, switchColors } from './common';
import { isNotificationCaptureOn, isSmsCaptureOn, setNotificationCaptureOn, setSmsCaptureOn } from '@/capture/captureSettings';
import { startSmsListenerServiceAsync, stopSmsListenerServiceAsync } from 'expo-sms-listener';
import { KoshButton } from '@/components/KoshButton';

type Status = boolean | null;

export function PermissionsSection() {
  const c = useKoshTheme();
  const [listener, setListener] = useState<Status>(null);
  const [sms, setSms] = useState<Status>(null);
  const [post, setPost] = useState<Status>(null);
  const [readNotifs, setReadNotifs] = useState(true);
  const [readSms, setReadSms] = useState(true);
  useEffect(() => {
    isNotificationCaptureOn().then(setReadNotifs).catch(e => console.error('capture setting read failed', e));
    isSmsCaptureOn().then(setReadSms).catch(e => console.error('sms setting read failed', e));
  }, []);
  // Off also stops the background SMS service (and its ongoing notification); on restarts it if SMS permission is granted.
  const toggleSms = (on: boolean) => {
    setReadSms(on);
    setSmsCaptureOn(on)
      .then(() => (on ? checkSmsPermissionAsync().then(r => (r.granted ? startSmsListenerServiceAsync() : undefined)) : stopSmsListenerServiceAsync()))
      .catch(e => console.error('sms setting save failed', e));
  };
  const toggleNotifs = (on: boolean) => { setReadNotifs(on); setNotificationCaptureOn(on).catch(e => console.error('capture setting save failed', e)); };
  const refresh = useCallback(() => {
    hasNotificationAccess().then(setListener).catch(e => console.error('listener status failed', e));
    checkSmsPermissionAsync().then(r => setSms(r.granted)).catch(e => console.error('sms status failed', e));
    notifee.getNotificationSettings().then(s => setPost(s.authorizationStatus >= 1)).catch(e => console.error('notif status failed', e)); // DENIED=0, AUTHORIZED=1
  }, []);
  useEffect(() => {
    refresh();
    const sub = AppState.addEventListener('change', s => { if (s === 'active') refresh(); }); // user returns from system settings
    return () => sub.remove();
  }, [refresh]);
  const label = (s: Status) => (s === null ? 'Checking…' : s ? 'Granted' : 'Not granted');
  const row = (title: string, status: string, btn: string, onPress: () => void) => (
    <View style={[styles.row, { backgroundColor: c.surfaceContainer }]}>
      <View style={styles.rowLabel}>
        <Text style={[typography.bodyLg, { color: c.onSurface }]}>{title}</Text>
        <Text style={[typography.bodyLg, { color: c.onSurfaceVariant }]}>{status}</Text>
      </View>
      <KoshButton compact tonal label={btn} onPress={onPress} />
    </View>
  );
  return (
    <Section title="PERMISSIONS">
      <View style={[styles.row, { backgroundColor: c.surfaceContainer }]}>
        <View style={styles.rowLabel}>
          <Text style={[typography.bodyLg, { color: c.onSurface }]}>Read bank & UPI app notifications</Text>
          <Text style={[typography.bodyLg, { color: c.onSurfaceVariant }]}>
            {readNotifs ? 'Captures payments the moment the app notifies, before the SMS arrives' : 'Off: only bank SMS are read. To stop Android sending notifications to Kosh at all, also turn off Notification access below.'}
          </Text>
        </View>
        <Switch {...switchColors(c, readNotifs)} value={readNotifs} onValueChange={toggleNotifs} accessibilityLabel="Read bank and UPI app notifications" />
      </View>
      <View style={[styles.row, { backgroundColor: c.surfaceContainer }]}>
        <View style={styles.rowLabel}>
          <Text style={[typography.bodyLg, { color: c.onSurface }]}>Read bank SMS</Text>
          <Text style={[typography.bodyLg, { color: c.onSurfaceVariant }]}>
            {readSms ? 'Reads only messages from your banks; personal SMS are never read' : 'Off: no SMS are read and the background SMS service stops'}
          </Text>
        </View>
        <Switch {...switchColors(c, readSms)} value={readSms} onValueChange={toggleSms} accessibilityLabel="Read bank SMS" />
      </View>
      {row('Notification access', label(listener), 'Open', openNotificationSettings)}
      {row('SMS access', label(sms), 'Request', () => { enableSmsCapture().then(refresh).catch(e => console.error('sms request failed', e)); })}
      {row('Notifications', label(post), 'Request', () => { requestNotificationPermission().then(refresh).catch(e => console.error('post-notifications request failed', e)); })}
      {/* shortcut: Android has no cheap JS-readable battery-exemption status, so this row only opens the setting */}
      {row('Background activity', 'Allow Kosh to run in the background', 'Open', () => { Linking.sendIntent('android.settings.IGNORE_BATTERY_OPTIMIZATION_SETTINGS').catch(e => console.error('battery settings failed', e)); })}
    </Section>
  );
}
