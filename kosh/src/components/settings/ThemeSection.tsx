import { View } from 'react-native';
import { KoshChip } from '@/components/KoshChip';
import { MODES, setThemePrefs, useThemeOptions, useThemePrefs, type ThemePrefs } from '@/theme/theme';
import { spacing } from '@/theme/tokens';
import { Section } from './common';

const MODE_LABEL = { system: 'System', light: 'Light', dark: 'Dark' } as const;
const save = (p: Partial<ThemePrefs>) => setThemePrefs(p).catch(e => console.error('theme save failed', e));
const rowStyle = { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.stackGapSm } as const;

export function ThemeSection() {
  const { theme, mode } = useThemePrefs();
  const options = useThemeOptions();
  const shown = options.some(o => o.key === theme) ? theme : 'matcha'; // Material You without wallpaper colours shows as Matcha
  return (
    <Section title="THEME">
      <View accessibilityRole="radiogroup" accessibilityLabel="Theme" style={rowStyle}>
        {options.map(o => (
          <KoshChip key={o.key} accessibilityRole="radio" label={o.label} selected={o.key === shown} color={o.dot} onPress={() => save({ theme: o.key })} />
        ))}
      </View>
      <View accessibilityRole="radiogroup" accessibilityLabel="Light or dark mode" style={rowStyle}>
        {MODES.map(m => (
          <KoshChip key={m} accessibilityRole="radio" label={MODE_LABEL[m]} selected={m === mode} onPress={() => save({ mode: m })} />
        ))}
      </View>
    </Section>
  );
}
