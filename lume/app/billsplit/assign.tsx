import { useEffect, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { loadBillItems, type SplitPerson } from '@/billsplit/BillSplitService';
import type BillSplitItem from '@/db/models/BillSplitItem';
import { formatINR } from '@/format/currency';
import { useLumeTheme } from '@/theme/theme';
import { fonts, radius, spacing, typography } from '@/theme/tokens';
import { LumeButton } from '@/components/LumeButton';

export default function AssignScreen() {
  const c = useLumeTheme();
  const { billId, people: raw } = useLocalSearchParams<{ billId: string; people: string }>();
  const people: SplitPerson[] = JSON.parse(raw ?? '[]');
  const [items, setItems] = useState<BillSplitItem[]>([]);
  const [assign, setAssign] = useState<Record<string, string[]>>({});

  useEffect(() => { loadBillItems(billId).then(setItems).catch(e => console.error('load items failed', e)); }, [billId]);

  const toggle = (itemId: string, key: string) => setAssign(a => {
    const cur = a[itemId] ?? [];
    return { ...a, [itemId]: cur.includes(key) ? cur.filter(k => k !== key) : [...cur, key] };
  });
  const done = items.filter(i => (assign[i.id] ?? []).length > 0).length;
  const complete = items.length > 0 && done === items.length;

  return (
    <ScrollView style={{ backgroundColor: c.background }} contentContainerStyle={styles.root}>
      <Text style={[typography.headlineMdMobile, { color: c.onSurface }]}>Who had what?</Text>
      <Text accessibilityLiveRegion="polite" style={[typography.bodyLg, { color: c.onSurfaceVariant }]}>{done} of {items.length} items assigned. Shared items split evenly.</Text>
      {items.map(it => {
        const who = assign[it.id] ?? [];
        return (
          <View key={it.id} style={[styles.card, { backgroundColor: c.surfaceContainerLow, borderColor: who.length ? c.outlineVariant : c.warning }]}>
            <View style={styles.row}>
              <Text style={[typography.bodyLg, { color: c.onSurface, flex: 1 }]}>{it.itemName}</Text>
              <Text style={[typography.bodyLg, { color: c.onSurface, fontFamily: fonts.monetary }]}>{formatINR(it.price)}</Text>
            </View>
            <View style={styles.wrap}>
              {people.map(p => {
                const on = who.includes(p.key);
                return (
                  <Pressable key={p.key} accessibilityRole="checkbox" accessibilityState={{ checked: on }} accessibilityLabel={`${p.name} for ${it.itemName}`} onPress={() => toggle(it.id, p.key)}
                    style={[styles.chip, { backgroundColor: on ? c.primary : c.surface, borderColor: c.outline }]}>
                    <Text style={[typography.bodyLg, { color: on ? c.onPrimary : c.onSurface }]}>{p.name}</Text>
                  </Pressable>
                );
              })}
            </View>
          </View>
        );
      })}
      <LumeButton label="Next: summary" disabled={!complete} onPress={() => router.push({ pathname: '/billsplit/summary', params: { billId, people: raw, assign: JSON.stringify(assign) } })} />
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  root: { padding: spacing.containerPadding, gap: spacing.stackGapMd },
  card: { borderWidth: 1, borderRadius: radius.control, padding: spacing.stackGapMd, gap: spacing.stackGapSm },
  row: { flexDirection: 'row', gap: spacing.stackGapSm, alignItems: 'center' },
  wrap: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.stackGapSm },
  chip: { borderWidth: 1, borderRadius: radius.chip, paddingVertical: spacing.stackGapSm, paddingHorizontal: spacing.stackGapMd },
  next: { alignItems: 'center', padding: spacing.stackGapMd, borderRadius: radius.control },
});
