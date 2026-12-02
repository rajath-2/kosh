import { useState } from 'react';
import { Alert, Pressable, RefreshControl, SectionList, StyleSheet, Text, View } from 'react-native';
import { usePullToRefresh } from '@/hooks/usePullToRefresh';
import { SwipeableRow } from '@/components/SwipeableRow';
import type Transaction from '@/db/models/Transaction';
import { CategoryPickerSheet } from '@/components/CategoryPickerSheet';
import { RecipientLabelSheet } from '@/components/RecipientLabelSheet';
import { NoteSheet } from '@/components/NoteSheet';
import { ActionSheet, type SheetAction } from '@/components/ActionSheet';
import { UnparsedFillSheet } from '@/components/UnparsedFillSheet';
import { ManualEntryFab } from '@/components/ManualEntryFab';
import { SplitBillFab } from '@/components/SplitBillFab';
import { TransactionRow } from '@/components/TransactionRow';
import { NeedsReviewHeader } from '@/components/NeedsReviewSection';
import { useTransactions } from '@/hooks/useTransactions';
import { deleteTransaction } from '@/transactions/TransactionService';
import { unmarkTransfer } from '@/transfers/TransferService';
import { groupByDay } from '@/format/dayGroups';
import { useKoshTheme } from '@/theme/theme';
import { spacing, typography } from '@/theme/tokens';

const Separator = () => <View style={{ height: spacing.stackGapSm }} />;

type Section = { title: string; review?: boolean; data: Transaction[] };

export default function HistoryScreen() {
  const c = useKoshTheme();
  const { needsReview, categorized, categories } = useTransactions();

  const [fillId, setFillId] = useState<string | null>(null);
  const [pickId, setPickId] = useState<string | null>(null);
  const [labelTxn, setLabelTxn] = useState<Transaction | null>(null);
  const [noteTxn, setNoteTxn] = useState<Transaction | null>(null);
  const [more, setMore] = useState<{ title: string; actions: SheetAction[] } | null>(null);
  const pull = usePullToRefresh();
  const usage: Record<string, number> = {};
  for (const t of categorized) usage[t.categoryId] = (usage[t.categoryId] ?? 0) + 1;

  const sections: Section[] = [
    ...(needsReview.length ? [{ title: 'Needs Review', review: true, data: needsReview }] : []),
    ...groupByDay(categorized, t => t.occurredAt),
  ];

  if (!sections.length) {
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
        // Long-press / More on a categorized, unlinked debit labels the recipient (→ money_sent).
        const isTransfer = categories[item.categoryId]?.systemKey === 'internal_transfer';
        const canLabel = item.direction === 'debit' && !locked && !item.isUnparsed && item.status === 'categorized';
        const row = <TransactionRow txn={item} category={categories[item.categoryId]} highContrast={section.review} />;
        const remove = () => Alert.alert('Delete transaction?', `${item.merchantRaw} will be removed. This can't be undone.`, [
          { text: 'Cancel', style: 'cancel' },
          { text: 'Delete', style: 'destructive', onPress: () => {
            deleteTransaction(item.id)
              .then(refusal => { if (refusal) Alert.alert("Can't delete", refusal); })
              .catch(e => console.error('delete transaction failed', e));
          } },
        ]);
        const more = () => setMore({ title: item.merchantRaw, actions: [
          { label: item.note ? 'Edit note' : 'Add note', icon: 'edit-note', onPress: () => setNoteTxn(item) },
          ...(canLabel ? [{ label: 'Label recipient', icon: 'person-add-alt' as const, onPress: () => setLabelTxn(item) }] : []),
          ...(isTransfer
            ? [{ label: 'Not a transfer', icon: 'call-split' as const, onPress: () => { unmarkTransfer(item.id).catch(e => console.error('unmark transfer failed', e)); } }] : []),
          { label: 'Delete', icon: 'delete-outline', destructive: true, onPress: remove },
        ] });
        // Linked rows can't be recategorized, but can still be deleted (the service unlinks the other leg).
        if (locked) return <SwipeableRow onMore={more}>{row}</SwipeableRow>;
        return (
          <SwipeableRow onCategorize={categorize} onMore={more}>
            <Pressable accessibilityRole="button" onPress={categorize} onLongPress={canLabel ? () => setLabelTxn(item) : undefined}>{row}</Pressable>
          </SwipeableRow>
        );
      }}
      ItemSeparatorComponent={Separator}
      SectionSeparatorComponent={Separator}
    />
    <UnparsedFillSheet txnId={fillId} onClose={() => setFillId(null)} onSaved={id => { setFillId(null); setPickId(id); }} />
    <RecipientLabelSheet txnId={labelTxn?.id ?? null} merchantRaw={labelTxn?.merchantRaw ?? ''} onClose={() => setLabelTxn(null)} />
    <ActionSheet title={more?.title} actions={more?.actions ?? null} onClose={() => setMore(null)} />
    <NoteSheet txnId={noteTxn?.id ?? null} initial={noteTxn?.note ?? ''} onClose={() => setNoteTxn(null)} />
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
