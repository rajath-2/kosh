import { useState } from 'react';
import { Pressable, StyleSheet } from 'react-native';
import { MaterialIcons } from '@expo/vector-icons';
import { ManualEntryModal } from './ManualEntryModal';
import { useKoshTheme } from '@/theme/theme';
import { spacing } from '@/theme/tokens';

/** FAB + modal in one: screens just render <ManualEntryFab /> inside a flex container. */
export function ManualEntryFab() {
  const c = useKoshTheme();
  const [open, setOpen] = useState(false);
  return (
    <>
      <Pressable accessibilityRole="button" accessibilityLabel="Add transaction" onPress={() => setOpen(true)}
        style={[styles.fab, { backgroundColor: c.primaryContainer }]}>
        <MaterialIcons name="add" size={28} color={c.onPrimaryContainer} />
      </Pressable>
      <ManualEntryModal visible={open} onClose={() => setOpen(false)} />
    </>
  );
}

const styles = StyleSheet.create({
  fab: { position: 'absolute', right: spacing.containerPadding, bottom: spacing.containerPadding, height: 56, width: 56, borderRadius: 28, alignItems: 'center', justifyContent: 'center', elevation: 4 },
});
