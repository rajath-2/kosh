import { useEffect, useSyncExternalStore } from 'react';
import { Pressable, Text, View } from 'react-native';
import { MaterialIcons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import { dismissUpdate } from '@/update/updateCheck';
import { getUpdateState, hideBanner, runScheduledOnce, subscribeUpdate } from '@/update/updateDownload';
import { useKoshTheme } from '@/theme/theme';
import { radius, spacing, typography } from '@/theme/tokens';

/** Home card for an update found by the monthly check (the check only runs when due and enabled). */
export function UpdateBanner() {
  const c = useKoshTheme();
  const router = useRouter();
  const { release, banner } = useSyncExternalStore(subscribeUpdate, getUpdateState);
  useEffect(runScheduledOnce, []);
  if (!banner || !release) return null;
  const dismiss = () => { hideBanner(); dismissUpdate(release.version).catch(e => console.error('update dismiss failed', e)); };
  return (
    // Sibling buttons, not nested: TalkBack merges a pressable parent's children and Dismiss would be unreachable.
    <View style={{ flexDirection: 'row', alignItems: 'center', paddingRight: spacing.stackGapMd, borderRadius: radius.control, backgroundColor: c.secondaryContainer }}>
      <Pressable accessibilityRole="button" accessibilityLabel="Open update in Settings" onPress={() => router.push('/settings')}
        style={{ flex: 1, flexDirection: 'row', alignItems: 'center', gap: spacing.stackGapMd, padding: spacing.stackGapMd }}>
        <MaterialIcons name="system-update" size={24} color={c.onSecondaryContainer} />
        <View style={{ flex: 1 }}>
          <Text style={[typography.bodyLgSemibold, { color: c.onSecondaryContainer }]}>Kosh {release.version} is available</Text>
          <Text style={[typography.labelCaps, { color: c.onSecondaryContainer }]}>Tap to update</Text>
        </View>
      </Pressable>
      <Pressable accessibilityRole="button" accessibilityLabel="Dismiss update" onPress={dismiss} hitSlop={12}>
        <MaterialIcons name="close" size={24} color={c.onSecondaryContainer} />
      </Pressable>
    </View>
  );
}
