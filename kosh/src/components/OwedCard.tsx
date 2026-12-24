import { Pressable, Text, View } from 'react-native';
import { MaterialIcons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import { useReceivables } from '@/hooks/useReceivables';
import { summarizeByPerson, totalOutstanding } from '@/receivables/ReceivableService';
import { formatINR } from '@/format/currency';
import { useKoshTheme } from '@/theme/theme';
import { fonts, radius, spacing, typography } from '@/theme/tokens';

/** Home entry to the owed tracker: total + people when something is owed, otherwise a discoverable link. */
export function OwedCard() {
  const c = useKoshTheme();
  const router = useRouter();
  const rows = useReceivables();
  if (!rows) return null; // loading: don't flash the empty-state link
  const mine = rows.filter(r => !r.iOwe);
  const total = totalOutstanding(mine);
  const debt = totalOutstanding(rows.filter(r => r.iOwe));
  const people = summarizeByPerson(mine).length;
  const open = () => router.push('/owed');
  if (total <= 0 && debt <= 0) {
    return (
      <Pressable accessibilityRole="link" onPress={open} style={{ alignSelf: 'flex-start', flexDirection: 'row', alignItems: 'center', gap: 4 }}>
        <MaterialIcons name="payments" size={18} color={c.primary} />
        <Text style={[typography.bodyLg, { color: c.primary }]}>Track money owed</Text>
      </Pressable>
    );
  }
  return (
    <Pressable accessibilityRole="button" onPress={open}
      style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.stackGapMd, padding: spacing.stackGapMd, borderRadius: radius.control, backgroundColor: c.secondaryContainer }}>
      <MaterialIcons name="payments" size={24} color={c.onSecondaryContainer} />
      <View style={{ flex: 1 }}>
        <Text style={[typography.bodyLgSemibold, { color: c.onSecondaryContainer }]}>
          {total > 0 ? "You're owed " : 'You owe '}<Text style={{ fontFamily: fonts.monetary }}>{formatINR(total > 0 ? total : debt)}</Text>
        </Text>
        <Text style={[typography.labelCaps, { color: c.onSecondaryContainer }]}>{total <= 0 ? 'Tap to see who' : `${people} ${people === 1 ? 'person' : 'people'}${debt > 0 ? ` · you owe ${formatINR(debt)}` : ''}`}</Text>
      </View>
      <MaterialIcons name="chevron-right" size={24} color={c.onSecondaryContainer} />
    </Pressable>
  );
}
