import { useEffect, useState, useSyncExternalStore } from 'react';
import { Switch, Text, View } from 'react-native';
import { styles, switchColors } from './common';
import { useKoshTheme } from '@/theme/theme';
import { spacing, typography } from '@/theme/tokens';
import { KoshButton } from '@/components/KoshButton';
import { isAutoCheckOn, setAutoCheckOn } from '@/update/updateCheck';
import { cancelUpdateDownload, checkNow, downloadAndInstall, getUpdateState, subscribeUpdate } from '@/update/updateDownload';

const AUTO_TITLE = 'Check for updates every month';

export function UpdateRow() {
  const c = useKoshTheme();
  const { phase, release, progress, error, upToDate } = useSyncExternalStore(subscribeUpdate, getUpdateState);
  const [auto, setAuto] = useState(true);
  useEffect(() => { isAutoCheckOn().then(setAuto).catch(e => console.error('update setting read failed', e)); }, []);
  const toggle = (v: boolean) => { setAuto(v); setAutoCheckOn(v).catch(e => console.error('update setting save failed', e)); };
  const body = [typography.bodyLg, { color: c.onSurfaceVariant }];
  const status =
    phase === 'checking' ? 'Checking…'
    : phase === 'downloading' ? `Downloading ${Math.round((progress ?? 0) * 100)}%`
    : phase === 'ready' ? 'Downloaded. Tap Install if the installer closed.'
    : release ? `Kosh ${release.version} is available · ${Math.round(release.apkSize / 1e6)} MB. Use Wi-Fi.`
    : upToDate ? "You're on the latest version" : null;
  return (
    <View style={{ gap: spacing.stackGapSm }}>
      <View style={[styles.row, { backgroundColor: c.surfaceContainer }]}>
        <View style={styles.rowLabel}>
          <Text style={[typography.bodyLg, { color: c.onSurface }]}>{AUTO_TITLE}</Text>
          <Text style={body}>Only contacts GitHub when a check runs</Text>
        </View>
        <Switch {...switchColors(c, auto)} value={auto} onValueChange={toggle} accessibilityLabel={AUTO_TITLE} />
      </View>
      {status && <Text style={body}>{status}</Text>}
      {error && <Text style={[typography.bodyLg, { color: c.error }]}>{error}</Text>}
      {phase === 'downloading' ? <KoshButton compact tonal label="Cancel download" onPress={cancelUpdateDownload} />
        : release ? <KoshButton compact tonal label={phase === 'ready' ? 'Install' : 'Download & install'} onPress={downloadAndInstall} disabled={phase === 'checking'} />
        : <KoshButton compact tonal label="Check for updates" onPress={checkNow} disabled={phase === 'checking'} />}
    </View>
  );
}
