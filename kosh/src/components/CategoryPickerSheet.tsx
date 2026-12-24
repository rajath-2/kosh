import { useRef } from 'react';
import { Alert, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { MaterialIcons } from '@expo/vector-icons';
import { useCategories } from '@/hooks/useCategories';
import { captureService } from '@/capture/CaptureService';
import { markAsTransfer } from '@/transfers/TransferService';
import { markRefund } from '@/transactions/TransactionService';
import { categoryIcon } from '@/format/categoryIcon';
import { BlurSheet } from '@/components/BlurSheet';
import { hapticLight } from '@/lib/haptics';
import { useKoshTheme } from '@/theme/theme';
import { spacing, typography } from '@/theme/tokens';

type Props = { txnId: string | null; usage: Record<string, number>; onClose: () => void; refund?: boolean };

/** Files a transaction under a category. With `refund` the pick is the category the money came back from. */
export function CategoryPickerSheet({ txnId, usage, onClose, refund }: Props) {
  const c = useKoshTheme();
  const { pickable, categories } = useCategories();
  const busy = useRef(false); // guards double-tap while the write is in flight
  const transfer = categories.find(x => x.systemKey === 'internal_transfer');
  const received = categories.find(x => x.systemKey === 'money_received');
  const pick = async (categoryId: string) => {
    if (busy.current) return;
    busy.current = true;
    try {
      if (refund) { await markRefund(txnId!, categoryId); hapticLight(); }
      else if (categoryId === transfer?.id) {
        const r = await markAsTransfer(txnId!);
        if (r) hapticLight();
        if (r === 'single') Alert.alert('Marked as transfer', "No matching entry from your other account was found, so only this one was marked. If it arrives later, mark it too.");
        if (!r) Alert.alert("Can't mark as transfer", 'This entry is part of a transfer, bill split or repayment already.');
      } else if (await captureService.applyCategory(txnId!, categoryId, 'app')) hapticLight();
      else Alert.alert("Can't recategorize", 'This entry is part of a transfer, bill split or repayment, so its category is managed automatically.');
      onClose();
    } catch (e) {
      console.error('apply category failed', e);
    } finally {
      busy.current = false;
    }
  };
  return (
    <BlurSheet visible={!!txnId} onClose={onClose}>
      <View style={styles.sheet}>
        <Text style={[typography.headlineMdMobile, { color: c.onSurface }]}>{refund ? 'Refund for which category?' : 'Choose category'}</Text>
        <ScrollView style={styles.list} contentContainerStyle={{ paddingRight: spacing.stackGapSm }} nestedScrollEnabled>
          {categories.filter(x => (refund ? !x.systemKey : x === transfer || x === received || pickable.includes(x))).map(cat => (
            <Pressable key={cat.id} accessibilityRole="button" onPress={() => pick(cat.id)} style={styles.row}>
              <MaterialIcons name={cat.systemKey === 'money_sent' ? 'send' : cat.systemKey === 'internal_transfer' ? 'swap-horiz' : categoryIcon(cat.name, cat.systemKey, cat.icon)} size={24} color={c.onSecondaryContainer} />
              <Text style={[typography.bodyLg, styles.name, { color: c.onSurface }]}>{cat.name}</Text>
              <Text style={[typography.labelCaps, { color: c.onSurfaceVariant }]}>{usage[cat.id] ?? 0}</Text>
            </Pressable>
          ))}
        </ScrollView>
      </View>
    </BlurSheet>
  );
}

const styles = StyleSheet.create({
  sheet: { padding: spacing.containerPadding, gap: spacing.stackGapSm },
  list: { maxHeight: 360 },
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.stackGapMd, paddingVertical: spacing.stackGapMd },
  name: { flex: 1 },
});
