import { useMemo, useState } from 'react';
import { Pressable, SectionList, StyleSheet, Text, View } from 'react-native';
import { TransferRow } from '@/components/TransferRow';
import { useTransfers } from '@/hooks/useTransfers';
import { useOwnAccounts } from '@/hooks/useOwnAccounts';
import { buildTransferItems, type TransferFilter, type TransferItem } from '@/format/transferItems';
import { groupByDay } from '@/format/dayGroups';
import { useKoshTheme } from '@/theme/theme';
import { radius, spacing, typography } from '@/theme/tokens';
import { KoshChip } from '@/components/KoshChip';

const Separator = () => <View style={{ height: spacing.stackGapSm }} />;

const CHIPS: { key: TransferFilter; label: string }[] = [
  { key: 'all', label: 'All' }, { key: 'internal', label: 'Internal' }, { key: 'sent', label: 'Sent' }, { key: 'received', label: 'Received' },
];

export default function TransfersScreen() {
  const c = useKoshTheme();
  const { rows, contacts } = useTransfers();
  const accounts = useOwnAccounts();
  const [filter, setFilter] = useState<TransferFilter>('all');

  const accountLabels = useMemo(() => Object.fromEntries(accounts.map(a => [a.id, a.label])), [accounts]);
  const sections = useMemo(() => groupByDay(buildTransferItems(rows, filter), i => i.occurredAt), [rows, filter]);

  return (
    <View style={[styles.flex, { backgroundColor: c.background }]}>
      <View style={styles.chips}>
        {CHIPS.map(ch => (
          <KoshChip key={ch.key} label={ch.label} selected={filter === ch.key} onPress={() => setFilter(ch.key)} />
        ))}
      </View>
      {sections.length ? (
        <SectionList<TransferItem, { title: string; data: TransferItem[] }>
          contentContainerStyle={styles.list}
          sections={sections}
          keyExtractor={i => i.id}
          stickySectionHeadersEnabled
          renderSectionHeader={({ section }) => (
            <View style={{ backgroundColor: c.background }}>
              <Text style={[typography.labelCaps, styles.day, { color: c.onSurfaceVariant }]}>{section.title.toUpperCase()}</Text>
            </View>
          )}
          renderItem={({ item }) => <TransferRow item={item} accountLabels={accountLabels} contactLabels={contacts} />}
          ItemSeparatorComponent={Separator}
        />
      ) : (
        <View style={styles.empty}>
          <Text style={[typography.bodyLg, { color: c.onSurfaceVariant, textAlign: 'center' }]}>{filter === 'all' ? 'No transfers yet.' : `No ${{ internal: 'internal transfers', sent: 'money sent', received: 'money received' }[filter]} yet.`}</Text>
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.stackGapSm, padding: spacing.containerPadding, paddingBottom: 0 },
  chip: { paddingHorizontal: spacing.stackGapMd, paddingVertical: spacing.stackGapSm, borderRadius: radius.control },
  list: { padding: spacing.containerPadding },
  day: { paddingVertical: spacing.stackGapSm },
  empty: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: spacing.containerPadding },
});
