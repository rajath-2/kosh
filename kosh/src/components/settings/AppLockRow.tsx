import { useEffect, useState } from 'react';
import { Switch, Text, View } from 'react-native';
import { useKoshTheme } from '@/theme/theme';
import { spacing, typography } from '@/theme/tokens';
import { deviceLockAvailable, isAppLockEnabled, requestUnlock, setAppLockEnabled } from '@/auth/AppLock';
import { styles, switchColors } from './common';

export function AppLockRow() {
  const c = useKoshTheme();
  const [enabled, setEnabled] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const [deviceOk, setDeviceOk] = useState(true);
  useEffect(() => {
    isAppLockEnabled().then(setEnabled).catch(e => console.error('app lock read failed', e));
    deviceLockAvailable().then(setDeviceOk).catch(e => console.error('device lock check failed', e));
  }, []);
  const toggle = async (next: boolean) => {
    setMsg(null);
    try {
      if (next) {
        if (!(await deviceLockAvailable())) { setMsg('Set up a device lock first'); return; }
        if (!(await requestUnlock())) { setMsg('Authentication failed'); return; } // enabling requires a successful auth
      }
      await setAppLockEnabled(next);
      setEnabled(next);
    } catch (e) { console.error('app lock toggle failed', e); setMsg('Could not change App Lock'); }
  };
  return (
    <View style={{ gap: spacing.stackGapSm }}>
      <View style={[styles.row, { backgroundColor: c.surfaceContainer }]}>
        <Text style={[typography.bodyLg, { color: c.onSurface }]}>App Lock</Text>
        <Switch {...switchColors(c, enabled)} value={enabled} onValueChange={toggle} accessibilityLabel="App Lock" />
      </View>
      {msg && <Text style={[typography.bodyLg, { color: c.error }]}>{msg}</Text>}
      {enabled && !deviceOk && <Text style={[typography.bodyLg, { color: c.onSurfaceVariant }]}>No device lock set; app lock inactive</Text>}
    </View>
  );
}
