import { useState } from 'react';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { Pressable, RefreshControl, SectionList, StyleSheet, Text, View } from 'react-native';
import { usePullToRefresh } from '@/hooks/usePullToRefresh';
import { SwipeableRow } from '@/components/SwipeableRow';
import type Transaction from '@/db/models/Transaction';
import { CategoryPickerSheet } from '@/components/CategoryPickerSheet';
import { UnparsedFillSheet } from '@/components/UnparsedFillSheet';
import { ManualEntryFab } from '@/components/ManualEntryFab';
import { SplitBillFab } from '@/components/SplitBillFab';
import { TransactionRow } from '@/components/TransactionRow';
import { MORE_HINT, useTransactionMore } from '@/components/TransactionMoreMenu';
import { NeedsReviewHeader } from '@/components/NeedsReviewSection';
import { useTransactions } from '@/hooks/useTransactions';
import { groupByDay } from '@/format/dayGroups';
import { useKoshTheme } from '@/theme/theme';
import { KoshChip } from '@/components/KoshChip';
import { monthKey, monthLongLabel } from '@/lib/month';
import { normalizeMerchantKey } from '@/capture/merchantKey';
import { spacing, typography } from '@/theme/tokens';

const Separator = () => <View style={{ height: spacing.stackGapSm }} />;

type Section = { title: string; review?: boolean; data: Transaction[] };

export default function HistoryScreen() {
  const c = useKoshTheme();
  const { needsReview, categorized, categories } = useTransactions();
  // Set by Trends ("Food in November"); empty strings mean no filter, since cleared params can come back as ''.
  const { month = '', category = '', merchant = '' } = useLocalSearchParams<{ month?: string; category?: string; merchant?: string }>();
  const router = useRouter();
  const filtered = !!(month || category || merchant);
  const keep = (t: Transaction) => (!month || monthKey(t.occurredAt) === month) && (!category || t.categoryId === category)
    && (!merchant || normalizeMerchantKey(t.merchantRaw) === merchant); // same payee key Trends groups "Top places" by
  const payee = merchant ? (categorized.find(t => normalizeMerchantKey(t.merchantRaw) === merchant)?.merchantRaw.trim() ?? merchant) : '';
  const filterLabel = [payee, category && (categories[category]?.name ?? 'Category'), month ? monthLongLabel(month) : 'All time'].filter(Boolean).join(' · ');

  const [fillId, setFillId] = useState<string | null>(null);
  const [pickId, setPickId] = useState<string | null>(null);
  const pull = usePullToRefresh();
  const moreMenu = useTransactionMore(categories);
  const usage: Record<string, number> = {};
  for (const t of categorized) usage[t.categoryId] = (usage[t.categoryId] ?? 0) + 1;

  const sections: Section[] = [
    ...(needsReview.filter(keep).length ? [{ title: 'Needs Review', review: true, data: needsReview.filter(keep) }] : []),
    ...groupByDay(categorized.filter(keep), t => t.occurredAt),
  ];

  if (!sections.length && !filtered) {
    return (
      <View style={[styles.empty, { backgroundColor: c.background }]}>
        <Text style={[typography.bodyLg, styles.emptyText, { color: c.onSurfaceVariant }]}>
          No transactions yet — Kosh listens for your bank notifications.
        </Text>
        <SplitBillFab />
        <ManualEntryFab />
      </View>
    );
  }

  return (
    <View style={{ flex: 1 }}>
    <SectionList<Transaction, Section>
      refreshControl={<RefreshControl {...pull} colors={[c.primary]} progressBackgroundColor={c.surfaceContainer} />}
      style={{ backgroundColor: c.background }}
      contentContainerStyle={styles.list}
      sections={sections}
      ListHeaderComponent={filtered ? (
        <View style={{ flexDirection: 'row', paddingBottom: spacing.stackGapSm }}>
          <KoshChip selected label={`${filterLabel}  ✕`} onPress={() => router.setParams({ month: '', category: '', merchant: '' })} />
        </View>
      ) : null}
      ListEmptyComponent={<Text style={[typography.bodyLg, styles.emptyText, { color: c.onSurfaceVariant }]}>Nothing here for this filter.</Text>}
      keyExtractor={t => t.id}
      stickySectionHeadersEnabled
      renderSectionHeader={({ section }) => (
        <View style={{ backgroundColor: c.background }}>
          {section.review ? (
            <NeedsReviewHeader count={section.data.length} />
          ) : (
            <Text style={[typography.labelCaps, styles.day, { color: c.onSurfaceVariant }]}>{section.title.toUpperCase()}</Text>
          )}
        </View>
      )}
      renderItem={({ item, section }) => {
        // Linked rows (paired transfers/settlements) are system-managed; recategorizing would leave a dangling link.
        const locked = !!item.linkedTransactionId;
        const categorize = () => { if (item.isUnparsed) setFillId(item.id); else setPickId(item.id); };
        const row = <TransactionRow txn={item} category={categories[item.categoryId]} highContrast={section.review} />;
        const more = () => moreMenu.open(item);
        // Linked rows can't be recategorized, but can still be deleted (the service unlinks the other leg).
        if (locked) return <SwipeableRow onMore={more}><Pressable accessibilityHint={MORE_HINT} onLongPress={more}>{row}</Pressable></SwipeableRow>;
        return (
          <SwipeableRow onCategorize={categorize} onMore={more}>
            <Pressable accessibilityRole="button" accessibilityHint={MORE_HINT} onPress={categorize} onLongPress={more}>{row}</Pressable>
          </SwipeableRow>
        );
      }}
      ItemSeparatorComponent={Separator}
      SectionSeparatorComponent={Separator}
    />
    <UnparsedFillSheet txnId={fillId} onClose={() => setFillId(null)} onSaved={id => { setFillId(null); setPickId(id); }} />
    {moreMenu.sheets}
    <CategoryPickerSheet txnId={pickId} usage={usage} onClose={() => setPickId(null)} />
    <SplitBillFab />
    <ManualEntryFab />
    </View>
  );
}

const styles = StyleSheet.create({
  list: { padding: spacing.containerPadding },
  day: { paddingVertical: spacing.stackGapSm },
  empty: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: spacing.containerPadding },
  emptyText: { textAlign: 'center' },
});
