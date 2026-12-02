import { useRef } from 'react';
import type React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { MaterialIcons } from '@expo/vector-icons';
import { BlurSheet } from '@/components/BlurSheet';
import { useKoshTheme } from '@/theme/theme';
import { spacing, typography } from '@/theme/tokens';

export type SheetAction = { label: string; icon: React.ComponentProps<typeof MaterialIcons>['name']; onPress: () => void; destructive?: boolean };

/** Themed replacement for a native Alert menu: one row per action; swipe down or tap outside to close. */
export function ActionSheet({ title, actions, onClose }: { title?: string; actions: SheetAction[] | null; onClose: () => void }) {
  const c = useKoshTheme();
  const last = useRef({ title, actions: actions ?? [] }); // keeps rows on screen while the sheet slides away
  if (actions) last.current = { title, actions };
  const shown = last.current;
  return (
    <BlurSheet visible={!!actions} onClose={onClose}>
      <View style={styles.sheet}>
        {!!shown.title && <Text numberOfLines={1} style={[typography.headlineMdMobile, { color: c.onSurface }]}>{shown.title}</Text>}
        {shown.actions.map(a => {
          const color = a.destructive ? c.error : c.onSurface;
          return (
            <Pressable key={a.label} accessibilityRole="button" onPress={() => { onClose(); a.onPress(); }}
              style={({ pressed }) => [styles.row, pressed && { backgroundColor: c.surfaceContainerHigh }]}>
              <View style={[styles.icon, { backgroundColor: a.destructive ? c.errorContainer : c.secondaryContainer }]}>
                <MaterialIcons name={a.icon} size={22} color={a.destructive ? c.onErrorContainer : c.onSecondaryContainer} />
              </View>
              <Text style={[typography.bodyLgSemibold, { color }]}>{a.label}</Text>
            </Pressable>
          );
        })}
      </View>
    </BlurSheet>
  );
}

const styles = StyleSheet.create({
  sheet: { padding: spacing.containerPadding, gap: spacing.stackGapSm },
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.stackGapMd, paddingVertical: spacing.stackGapSm, borderRadius: 12 },
  icon: { width: 40, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center' },
});
