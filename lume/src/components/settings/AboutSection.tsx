import { Text } from 'react-native';
import Constants from 'expo-constants';
import { useLumeTheme } from '@/theme/theme';
import { typography } from '@/theme/tokens';
import { Section } from './common';

export function AboutSection() {
  const c = useLumeTheme();
  const body = [typography.bodyLg, { color: c.onSurfaceVariant }];
  return (
    <Section title="ABOUT">
      <Text style={body}>Kosh {Constants.expoConfig?.version ?? ''}</Text>
      <Text style={body}>MIT License</Text>
      <Text style={body}>All your data stays on this device.</Text>
    </Section>
  );
}
