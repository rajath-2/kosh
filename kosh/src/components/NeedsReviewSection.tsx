import { StyleSheet, Text, View } from 'react-native';
import { MaterialIcons } from '@expo/vector-icons';
import { useKoshTheme } from '@/theme/theme';
import { spacing, typography } from '@/theme/tokens';

export function NeedsReviewHeader({ count }: { count: number }) {
  const c = useKoshTheme();
  return (
    <View style={styles.header}>
      <MaterialIcons name="error" size={20} color={c.error} />
      <Text style={[typography.labelCaps, { color: c.error }]}>{count} NEED{count === 1 ? 'S' : ''} REVIEW</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  header: { flexDirection: 'row', alignItems: 'center', gap: spacing.stackGapSm, paddingVertical: spacing.stackGapSm },
});
