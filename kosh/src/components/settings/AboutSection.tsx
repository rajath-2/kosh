import { Text } from 'react-native';
import Constants from 'expo-constants';
import { useKoshTheme } from '@/theme/theme';
import { typography } from '@/theme/tokens';
import { Section } from './common';
import { UpdateRow } from './UpdateRow';

export function AboutSection() {
  const c = useKoshTheme();
  const body = [typography.bodyLg, { color: c.onSurfaceVariant }];
  return (
    <Section title="ABOUT">
      <Text style={body}>Kosh {Constants.expoConfig?.version ?? ''}</Text>
      <UpdateRow />
      <Text style={body}>MIT License</Text>
      <Text style={body}>All your data stays on this device.</Text>
    </Section>
  );
}
