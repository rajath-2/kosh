import { StyleSheet, Text, View } from 'react-native';
import { BlurSheet } from '@/components/BlurSheet';
import { KoshButton } from '@/components/KoshButton';
import { KoshChip } from '@/components/KoshChip';
import { monthKey, monthLongLabel, shiftMonth } from '@/lib/month';
import { useKoshTheme } from '@/theme/theme';
import { spacing, typography } from '@/theme/tokens';

export type HistoryFilter = { month: string; category: string; merchant: string; account: string; type: string };
export const NO_FILTER: HistoryFilter = { month: '', category: '', merchant: '', account: '', type: '' };
export const TYPES = [{ key: '', label: 'All' }, { key: 'debit', label: 'Money out' }, { key: 'credit', label: 'Money in' }];

type Option = { key: string; label: string };

/** Month, direction, category and account filters for History; each tap applies right away. */
export function HistoryFilterSheet({ visible, value, categories, accounts, onChange, onClose }: {
  visible: boolean; value: HistoryFilter; categories: Option[]; accounts: Option[]; onChange: (f: Partial<HistoryFilter>) => void; onClose: () => void;
}) {
  const c = useKoshTheme();
  const now = monthKey(new Date());
  const months = [0, -1, -2, -3, -4, -5].map(d => shiftMonth(now, d));
  if (value.month && !months.includes(value.month)) months.push(value.month);
  const group = (title: string, field: keyof HistoryFilter, options: Option[]) => (
    <>
      <Text style={[typography.labelCaps, { color: c.onSurfaceVariant }]}>{title}</Text>
      <View style={styles.row}>
        {options.map(o => <KoshChip key={o.key} label={o.label} selected={value[field] === o.key} onPress={() => onChange({ [field]: o.key })} accessibilityRole="radio" />)}
      </View>
    </>
  );
  return (
    <BlurSheet visible={visible} onClose={onClose}>
      <View style={styles.sheet}>
        <Text style={[typography.headlineMdMobile, { color: c.onSurface }]}>Filter</Text>
        {group('WHEN', 'month', [{ key: '', label: 'All time' }, ...months.map(m => ({ key: m, label: monthLongLabel(m, 'short') }))])}
        {group('DIRECTION', 'type', TYPES)}
        {group('CATEGORY', 'category', [{ key: '', label: 'All' }, ...categories])}
        {accounts.length > 0 && group('ACCOUNT', 'account', [{ key: '', label: 'All' }, ...accounts])}
        <KoshButton label="Done" onPress={onClose} />
        <KoshButton tonal label="Clear filters" onPress={() => { onChange(NO_FILTER); onClose(); }} />
      </View>
    </BlurSheet>
  );
}

const styles = StyleSheet.create({
  sheet: { padding: spacing.containerPadding, gap: spacing.stackGapMd },
  row: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.stackGapSm },
});
