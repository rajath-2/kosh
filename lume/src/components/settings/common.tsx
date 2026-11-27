import { useState, type ReactNode } from 'react';
import { StyleSheet, Text, TextInput, View } from 'react-native';
import { useLumeTheme } from '@/theme/theme';
import { radius, spacing, typography } from '@/theme/tokens';
import { LumeButton } from '@/components/LumeButton';

/** Palette colours for a Switch (Android's default teal clashes with the app). Spread onto <Switch>. */
export const switchColors = (c: { secondaryContainer: string; surfaceContainerHighest: string; primary: string; outline: string }, on: boolean) => ({
  trackColor: { false: c.surfaceContainerHighest, true: c.secondaryContainer },
  thumbColor: on ? c.primary : c.outline,
});

export const styles = StyleSheet.create({
  container: { padding: spacing.containerPadding, gap: spacing.sectionMargin }, // status-bar inset comes from the root
  // Each setting is its own rounded tile. The fill is a translucent warm mid-tone from the palette, so it reads as a
  // slightly deeper cream in light mode and a slightly lifted burgundy in dark mode without a per-theme colour.
  // Rows wrap: when pill actions don't fit beside the label they move to the next line instead of crushing it.
  row: {
    flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'center', gap: spacing.stackGapSm,
    paddingVertical: 14, paddingHorizontal: 18, borderRadius: 22, backgroundColor: 'rgba(140, 90, 80, 0.13)',
  },
  rowLabel: { flexGrow: 1, flexShrink: 1, minWidth: 160 },
  actions: { flexDirection: 'row', gap: spacing.stackGapSm, marginLeft: 'auto' }, // row actions wrap together, right-aligned
  input: { borderWidth: 1, borderRadius: radius.control, padding: 10, flex: 1 },
});

export function Section({ title, children }: { title: string; children: ReactNode }) {
  const c = useLumeTheme();
  return (
    <View style={{ gap: spacing.stackGapSm }}>
      <Text accessibilityRole="header" style={[typography.labelCaps, { color: c.onSurfaceVariant }]}>{title}</Text>
      {children}
    </View>
  );
}

/** Inline rename/add field: a text box plus a save button. Errors from onSubmit are shown under it. */
export function NameEditor({ initial = '', label, action, onSubmit, onCancel }: {
  initial?: string; label: string; action: string; onSubmit: (v: string) => Promise<void>; onCancel?: () => void;
}) {
  const c = useLumeTheme();
  const [v, setV] = useState<{ text: string; error: string | null }>({ text: initial, error: null });
  return (
    <View style={{ gap: 4 }}>
      <View style={styles.row}>
        <TextInput accessibilityLabel={label} placeholder={label} placeholderTextColor={c.onSurfaceVariant} value={v.text}
          onChangeText={t => setV({ text: t, error: null })} style={[styles.input, { color: c.onSurface, borderColor: c.outline }]} />
        <LumeButton compact tonal label={action} onPress={() => onSubmit(v.text).then(() => setV({ text: initial, error: null }), e => setV({ text: v.text, error: e instanceof Error ? e.message : 'Failed' }))} />
        {onCancel && <LumeButton compact tonal label="Cancel" onPress={onCancel} />}
      </View>
      {v.error && <Text accessibilityRole="alert" style={[typography.bodyLg, { color: c.error }]}>{v.error}</Text>}
    </View>
  );
}