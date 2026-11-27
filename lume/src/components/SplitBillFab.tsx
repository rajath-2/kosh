import { Pressable, StyleSheet } from 'react-native';
import { MaterialIcons } from '@expo/vector-icons';
import { router } from 'expo-router';
import { useLumeTheme } from '@/theme/theme';
import { spacing } from '@/theme/tokens';

/** Small FAB stacked above ManualEntryFab; opens the bill-split flow. */
export function SplitBillFab() {
  const c = useLumeTheme();
  return (
    <Pressable accessibilityRole="button" accessibilityLabel="Split a bill" onPress={() => router.push('/billsplit/capture')}
      style={[styles.fab, { backgroundColor: c.secondaryContainer }]}>
      <MaterialIcons name="receipt-long" size={24} color={c.onSecondaryContainer} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  fab: { position: 'absolute', right: spacing.containerPadding + 4, bottom: spacing.containerPadding + 56 + spacing.stackGapSm, height: 48, width: 48, borderRadius: 24, alignItems: 'center', justifyContent: 'center', elevation: 4 },
});
