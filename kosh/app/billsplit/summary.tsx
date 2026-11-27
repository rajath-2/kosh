import { useEffect, useMemo, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { database } from '@/db';
import { computeSettlement, createSplit, summaryNeedsPick, loadBillDebitCandidates, loadBillItems, ME, type SplitPerson } from '@/billsplit/BillSplitService';
import type BillSplitItem from '@/db/models/BillSplitItem';
import type Transaction from '@/db/models/Transaction';
import { hapticSuccess } from '@/lib/haptics';
import { useOwnAccounts } from '@/hooks/useOwnAccounts';
import { useCategories } from '@/hooks/useCategories';
import { formatINR } from '@/format/currency';
import { useKoshTheme } from '@/theme/theme';
import { fonts, radius, spacing, typography } from '@/theme/tokens';
import type BillSplit from '@/db/models/BillSplit';
import { KoshButton } from '@/components/KoshButton';

export default function SummaryScreen() {
  const c = useKoshTheme();
  const { billId, people: rawP, assign: rawA } = useLocalSearchParams<{ billId: string; people: string; assign: string }>();
  const people: SplitPerson[] = useMemo(() => JSON.parse(rawP ?? '[]'), [rawP]);
  const assign: Record<string, string[]> = useMemo(() => JSON.parse(rawA ?? '{}'), [rawA]);
  const accounts = useOwnAccounts();
  const { pickable } = useCategories();
  const [items, setItems] = useState<BillSplitItem[]>([]);
  const [billTotal, setBillTotal] = useState(0);
  const [accountId, setAccountId] = useState<string | null>(null); // null = Me (cash)
  const [candidates, setCandidates] = useState<Transaction[]>([]);
  const [originalId, setOriginalId] = useState<string | null>(null);
  const [noneChosen, setNoneChosen] = useState(false); // explicit "paid another way"
  const [candLoading, setCandLoading] = useState(false);
  const [categoryId, setCategoryId] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState(false);

  useEffect(() => {
    loadBillItems(billId).then(setItems).catch(e => console.error('load items failed', e));
    database.get<BillSplit>('bill_splits').find(billId).then(b => setBillTotal(b.totalAmount)).catch(e => console.error('load bill failed', e));
  }, [billId]);

  useEffect(() => {
    setOriginalId(null); setNoneChosen(false); setCandidates([]);
    if (!accountId) { setCandLoading(false); return; }
    let stale = false;
    setCandLoading(true);
    loadBillDebitCandidates(billId, accountId)
      .then(r => { if (!stale) setCandidates(r); })
      .catch(e => console.error('candidates failed', e))
      .finally(() => { if (!stale) setCandLoading(false); });
    return () => { stale = true; };
  }, [billId, accountId]);

  const s = computeSettlement({ items: items.map(i => ({ price: i.price, assignees: assign[i.id] ?? [] })), total: billTotal, participants: people.map(p => p.key) });
  const pickOriginal = (t: Transaction | null) => { setOriginalId(t?.id ?? null); setNoneChosen(!t); if (t) setCategoryId(t.categoryId); };
  const needsPick = summaryNeedsPick({ loading: candLoading, candidateCount: candidates.length, originalId, noneChosen });
  const ready = items.length > 0 && billTotal > 0 && !needsPick && s.unassigned.length === 0 && !!categoryId && !saving;

  const done = async () => {
    setSaving(true); setError(false);
    try {
      await createSplit({
        billId, people, assignments: assign, categoryId: categoryId!, originalDebitId: originalId,
        paidBy: accountId ? { type: 'own_account', accountId } : { type: 'me' },
      });
      hapticSuccess();
      router.dismissAll();
    } catch (e) { console.error('bill split save failed', e); setError(true); setSaving(false); }
  };

  const chip = (on: boolean) => [styles.chip, { backgroundColor: on ? c.secondaryContainer : c.surfaceContainerLow, borderColor: on ? 'transparent' : `${c.outlineVariant}80` }];
  const chipText = (on: boolean) => [typography.bodyLg, { color: on ? c.onSecondaryContainer : c.onSurface }];
  return (
    <ScrollView style={{ backgroundColor: c.background }} contentContainerStyle={styles.root}>
      <Text style={[typography.headlineMdMobile, { color: c.onSurface }]}>Settle up</Text>
      {s.shares.map((sh, i) => (sh.key !== ME && sh.total === 0 ? null : (
        <View key={sh.key} style={styles.row}>
          <Text style={[typography.bodyLg, { color: c.onSurface, flex: 1 }]}>{people[i]!.name}{sh.key === ME ? ' (your share)' : ' owes you'}</Text>
          <Text style={[typography.bodyLg, { color: c.onSurface, fontFamily: fonts.monetary }]}>{formatINR(sh.total)}</Text>
        </View>
      )))}
      <Text style={[typography.bodyLg, { color: c.onSurfaceVariant }]}>Only your share counts toward your budget.</Text>

      <Text style={[typography.labelCaps, { color: c.onSurfaceVariant }]}>WHO PAID?</Text>
      <View style={styles.wrap}>
        <Pressable accessibilityRole="radio" accessibilityState={{ checked: !accountId }} onPress={() => setAccountId(null)} style={chip(!accountId)}><Text style={chipText(!accountId)}>Me (cash)</Text></Pressable>
        {accounts.map(a => (
          <Pressable key={a.id} accessibilityRole="radio" accessibilityState={{ checked: accountId === a.id }} onPress={() => setAccountId(a.id)} style={chip(accountId === a.id)}><Text style={chipText(accountId === a.id)}>{a.label}</Text></Pressable>
        ))}
      </View>

      {candidates.length > 0 && (
        <>
          <Text style={[typography.labelCaps, { color: c.onSurfaceVariant }]}>WHICH CAPTURED DEBIT WAS THIS BILL?</Text>
          <View style={styles.wrap}>
            {candidates.map(t => {
              const on = originalId === t.id;
              return (
                <Pressable key={t.id} accessibilityRole="radio" accessibilityState={{ checked: on }} onPress={() => pickOriginal(on ? null : t)} style={chip(on)}>
                  <Text style={chipText(on)}>{t.merchantRaw} · {formatINR(t.amount)} · {t.occurredAt.toLocaleString()}</Text>
                </Pressable>
              );
            })}
            <Pressable accessibilityRole="radio" accessibilityState={{ checked: noneChosen }} onPress={() => pickOriginal(null)} style={chip(noneChosen)}>
              <Text style={chipText(noneChosen)}>None of these (paid another way)</Text>
            </Pressable>
          </View>
        </>
      )}

      {!!accountId && !candLoading && candidates.length === 0 && (
        <Text accessibilityRole="alert" style={[typography.bodyLg, { color: c.error }]}>
          No matching bank debit found — if this payment hasn't been captured yet, the full amount may be counted again when it arrives.
        </Text>
      )}

      <Text style={[typography.labelCaps, { color: c.onSurfaceVariant }]}>CATEGORY FOR YOUR SHARE</Text>
      <View style={styles.wrap}>
        {pickable.map(k => (
          <Pressable key={k.id} accessibilityRole="radio" accessibilityState={{ checked: categoryId === k.id }} onPress={() => setCategoryId(k.id)} style={chip(categoryId === k.id)}><Text style={chipText(categoryId === k.id)}>{k.name}</Text></Pressable>
        ))}
      </View>

      {error && <Text accessibilityRole="alert" style={[typography.bodyLg, { color: c.error }]}>Could not save the split. Try again.</Text>}
      <KoshButton label="Done" disabled={!ready} onPress={done} />
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  root: { padding: spacing.containerPadding, gap: spacing.stackGapMd },
  row: { flexDirection: 'row', gap: spacing.stackGapSm, alignItems: 'center' },
  wrap: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.stackGapSm },
  chip: { borderWidth: 1, borderRadius: radius.chip, paddingVertical: spacing.stackGapSm, paddingHorizontal: spacing.stackGapMd },
  next: { alignItems: 'center', padding: spacing.stackGapMd, borderRadius: radius.control },
});
