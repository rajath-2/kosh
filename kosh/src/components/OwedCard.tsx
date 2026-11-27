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
  const total = totalOutstanding(rows);
  const people = summarizeByPerson(rows).length;
  const open = () => router.push('/owed');
  if (total <= 0) {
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
          You're owed <Text style={{ fontFamily: fonts.monetary }}>{formatINR(total)}</Text>
        </Text>
        <Text style={[typography.labelCaps, { color: c.onSecondaryContainer }]}>{people} {people === 1 ? 'person' : 'people'}</Text>
      </View>
      <MaterialIcons name="chevron-right" size={24} color={c.onSecondaryContainer} />
    </Pressable>
  );
}
