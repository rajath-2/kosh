import { useState, type ReactNode } from 'react';
import { LayoutAnimation, Pressable, Text, View } from 'react-native';
import { MaterialIcons } from '@expo/vector-icons';
import { useKoshTheme } from '@/theme/theme';
import { radius, spacing, typography } from '@/theme/tokens';

/**
 * A pill with a title and a one-line summary that opens to show its details below. Starts closed, so a screen of
 * these reads at a glance. `value` (an amount) always shows in full; only `summary` shortens with an ellipsis when
 * space runs out. `color` tints the summary (e.g. a warning).
 */
export function ExpandablePill({ title, summary, value, color, children }: { title: string; summary: string; value?: string; color?: string; children: ReactNode }) {
  const c = useKoshTheme();
  const [open, setOpen] = useState(false);
  const toggle = () => { LayoutAnimation.configureNext(LayoutAnimation.Presets.easeInEaseOut); setOpen(o => !o); };
  return (
    <View style={{ gap: spacing.stackGapSm }}>
      <Pressable onPress={toggle} accessibilityRole="button" accessibilityState={{ expanded: open }} accessibilityLabel={`${title}, ${summary}${value ? `, ${value}` : ''}`}
        style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.stackGapSm, minHeight: 48, paddingHorizontal: spacing.stackGapMd,
          borderRadius: radius.chip, backgroundColor: open ? c.secondaryContainer : c.surfaceContainer }}>
        <Text style={[typography.labelCaps, { color: open ? c.onSecondaryContainer : c.onSurfaceVariant }]}>{title}</Text>
        <View style={{ flex: 1, flexDirection: 'row', justifyContent: 'flex-end', gap: 6 }}>
          <Text numberOfLines={1} style={[typography.bodyLg, { flexShrink: 1, color: color ?? (open ? c.onSecondaryContainer : c.onSurface) }]}>{summary}</Text>
          {value && <Text style={[typography.bodyLg, { color: open ? c.onSecondaryContainer : c.onSurface }]}>{value}</Text>}
        </View>
        <MaterialIcons name={open ? 'expand-less' : 'expand-more'} size={22} color={open ? c.onSecondaryContainer : c.onSurfaceVariant} />
      </Pressable>
      {open && <View style={{ gap: spacing.stackGapSm, paddingHorizontal: 4 }}>{children}</View>}
    </View>
  );
}
