import { useEffect, useState } from 'react';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { MaterialIcons } from '@expo/vector-icons';
import { Pressable, RefreshControl, SectionList, StyleSheet, Text, TextInput, View } from 'react-native';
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
import { HistoryFilterSheet, NO_FILTER, TYPES, type HistoryFilter } from '@/components/HistoryFilterSheet';
import { ImportSmsButton } from '@/components/ImportSmsButton';
import { useCategories } from '@/hooks/useCategories';
import { useOwnAccounts } from '@/hooks/useOwnAccounts';
import { matchesSearch } from '@/format/historyFilter';
import { useFabsOnScroll } from '@/hooks/useFabsOnScroll';
import { useTransactions } from '@/hooks/useTransactions';
import { groupByDay } from '@/format/dayGroups';
import { useKoshTheme } from '@/theme/theme';
import { KoshChip } from '@/components/KoshChip';
import { monthKey, monthLongLabel } from '@/lib/month';
import { normalizeMerchantKey } from '@/capture/merchantKey';
import { radius, spacing, typography } from '@/theme/tokens';

const Separator = () => <View style={{ height: spacing.stackGapSm }} />;

type Section = { title: string; review?: boolean; data: Transaction[] };

export default function HistoryScreen() {
  const c = useKoshTheme();
  const { needsReview, categorized, categories } = useTransactions();
  const accounts = useOwnAccounts();
  const { categories: ordered } = useCategories();
  // Filters live in the route so Trends can set them ("Food in November"); empty strings mean no filter, since cleared params can come back as ''.
  const { month = '', category = '', merchant = '', account = '', type = '', txn = '' } = useLocalSearchParams<Partial<HistoryFilter> & { txn?: string }>();
  const [query, setQuery] = useState('');
  const [filtering, setFiltering] = useState(false);
  const router = useRouter();
  const filtered = !!(month || category || merchant || account || type);
  const keep = (t: Transaction) => (!month || monthKey(t.occurredAt) === month) && (!category || t.categoryId === category) && (!account || t.accountRef === account) && (!type || t.direction === type)
    && matchesSearch(t, query, categories[t.categoryId]?.name)
    && (!merchant || normalizeMerchantKey(t.merchantRaw) === merchant); // same payee key Trends groups "Top places" by
  const payee = merchant ? (categorized.find(t => normalizeMerchantKey(t.merchantRaw) === merchant)?.merchantRaw.trim() || merchant) : '';
  const filterLabel = [payee, category && (categories[category]?.name ?? 'Category'), type && TYPES.find(t => t.key === type)?.label, account && (accounts.find(a => a.id === account)?.label ?? 'Account'), month ? monthLongLabel(month) : 'All time'].filter(Boolean).join(' · ');

  const [fillId, setFillId] = useState<string | null>(null);
  const [pickId, setPickId] = useState<string | null>(null);
  const pull = usePullToRefresh();
  const fabs = useFabsOnScroll();
  const moreMenu = useTransactionMore(categories);
  // Opened from a categorize notification: go straight to filing that transaction, once.
  useEffect(() => {
    const t = txn && [...needsReview, ...categorized].find(x => x.id === txn);
    if (!t) return;
    router.setParams({ txn: '' });
    if (t.isUnparsed) setFillId(t.id); else if (!t.linkedTransactionId) setPickId(t.id);
  }, [txn, needsReview, categorized, router]);
  const usage: Record<string, number> = {};
  for (const t of categorized) usage[t.categoryId] = (usage[t.categoryId] ?? 0) + 1;

  const sections: Section[] = [
    ...(needsReview.filter(keep).length ? [{ title: 'Needs Review', review: true, data: needsReview.filter(keep) }] : []),
    ...groupByDay(categorized.filter(keep), t => t.occurredAt),
  ];

  if (!needsReview.length && !categorized.length) {
    return (
      <View style={[styles.empty, { backgroundColor: c.background }]}>
        <Text style={[typography.bodyLg, styles.emptyText, { color: c.onSurfaceVariant }]}>
          No transactions yet. New payments show up here by themselves.
        </Text>
        <ImportSmsButton />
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
      onScroll={fabs.onScroll}
      scrollEventThrottle={32}
      sections={sections}
      keyboardShouldPersistTaps="handled"
      ListHeaderComponent={
        <View style={{ gap: spacing.stackGapSm, paddingBottom: spacing.stackGapSm }}>
          <View style={[styles.search, { backgroundColor: c.surfaceContainer }]}>
            <MaterialIcons name="search" size={22} color={c.onSurfaceVariant} />
            <TextInput accessibilityLabel="Search transactions" placeholder="Name, note or amount" placeholderTextColor={c.onSurfaceVariant}
              value={query} onChangeText={setQuery} autoCorrect={false} returnKeyType="search" style={[typography.bodyLg, { flex: 1, color: c.onSurface, paddingVertical: 12 }]} />
            {!!query && (
              <Pressable accessibilityRole="button" accessibilityLabel="Clear search" onPress={() => setQuery('')} hitSlop={12}>
                <MaterialIcons name="close" size={22} color={c.onSurfaceVariant} />
              </Pressable>
            )}
            <Pressable accessibilityRole="button" accessibilityLabel="Filter transactions" accessibilityState={{ selected: filtered }} onPress={() => setFiltering(true)} hitSlop={12}>
              <MaterialIcons name="tune" size={22} color={filtered ? c.primary : c.onSurfaceVariant} />
            </Pressable>
          </View>
          {filtered && (
            <View style={{ flexDirection: 'row' }}>
              <KoshChip selected label={`${filterLabel}  ✕`} onPress={() => router.setParams(NO_FILTER)} />
            </View>
          )}
        </View>
      }
      ListEmptyComponent={<Text style={[typography.bodyLg, styles.emptyText, { color: c.onSurfaceVariant }]}>No transactions match.</Text>}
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
        const row = <TransactionRow txn={item} category={categories[item.categoryId]} highContrast={section.review} dated={section.review} />;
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
    <HistoryFilterSheet visible={filtering} value={{ month, category, merchant, account, type }} onChange={f => router.setParams(f)} onClose={() => setFiltering(false)}
      categories={ordered.map(k => ({ key: k.id, label: k.name }))} accounts={accounts.map(a => ({ key: a.id, label: a.label }))} />
    <CategoryPickerSheet txnId={pickId} usage={usage} onClose={() => setPickId(null)} />
    {fabs.shown && <SplitBillFab />}
    {fabs.shown && <ManualEntryFab />}
    </View>
  );
}

const styles = StyleSheet.create({
  list: { padding: spacing.containerPadding },
  day: { paddingVertical: spacing.stackGapSm },
  search: { flexDirection: 'row', alignItems: 'center', gap: spacing.stackGapSm, paddingHorizontal: spacing.stackGapMd, borderRadius: radius.control },
  empty: { gap: spacing.stackGapMd, flex: 1, alignItems: 'center', justifyContent: 'center', padding: spacing.containerPadding },
  emptyText: { textAlign: 'center' },
});
