import { useEffect, useRef, useState } from 'react';
import { Alert, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { MaterialIcons } from '@expo/vector-icons';
import type Transaction from '@/db/models/Transaction';
import { useDatabase } from '@/db/provider';
import { useCategories } from '@/hooks/useCategories';
import { markRefund, refundablePayments } from '@/transactions/TransactionService';
import { BlurSheet } from '@/components/BlurSheet';
import { categoryIcon } from '@/format/categoryIcon';
import { formatINR } from '@/format/currency';
import { merchantName } from '@/format/merchantName';
import { hapticLight } from '@/lib/haptics';
import { useKoshTheme } from '@/theme/theme';
import { spacing, typography } from '@/theme/tokens';

const day = (d: Date) => d.toLocaleDateString('en-IN', { day: 'numeric', month: 'short' });

/** Which payment did this money come back from? Its category and month get the refund. A payment Kosh doesn't have: pick just the category. */
export function RefundSheet({ txn, onClose }: { txn: Transaction | null; onClose: () => void }) {
  const c = useKoshTheme();
  const db = useDatabase();
  const { categories } = useCategories();
  const [payments, setPayments] = useState<Transaction[]>([]);
  const [byCategory, setByCategory] = useState(false);
  const busy = useRef(false); // guards double-tap while the write is in flight
  useEffect(() => {
    if (!txn) return;
    let live = true;
    setPayments([]); setByCategory(false);
    refundablePayments(txn, db).then(p => { if (live) { setPayments(p); setByCategory(!p.length); } }, e => { console.error('refund lookup failed', e); if (live) setByCategory(true); });
    return () => { live = false; };
  }, [db, txn]);
  const pick = async (of: { categoryId: string; occurredAt?: Date }) => {
    if (busy.current || !txn) return;
    busy.current = true;
    try { await markRefund(txn.id, of, db); hapticLight(); onClose(); }
    catch (e) { console.error('mark refund failed', e); Alert.alert('Something went wrong', 'Please try again.'); }
    finally { busy.current = false; }
  };
  const byId = Object.fromEntries(categories.map(k => [k.id, k]));
  const row = (key: string, icon: React.ComponentProps<typeof MaterialIcons>['name'], title: string, sub: string, amount: string, onPress: () => void) => (
    <Pressable key={key} accessibilityRole="button" onPress={onPress} style={styles.row}>
      <MaterialIcons name={icon} size={24} color={c.onSecondaryContainer} />
      <View style={styles.name}>
        <Text numberOfLines={1} style={[typography.bodyLg, { color: c.onSurface }]}>{title}</Text>
        {!!sub && <Text numberOfLines={1} style={[typography.labelCaps, { color: c.onSurfaceVariant }]}>{sub}</Text>}
      </View>
      {!!amount && <Text style={[typography.labelMonetary, { color: c.onSurface }]}>{amount}</Text>}
    </Pressable>
  );
  return (
    <BlurSheet visible={!!txn} onClose={onClose}>
      <View style={styles.sheet}>
        <Text style={[typography.headlineMdMobile, { color: c.onSurface }]}>{byCategory ? 'Refund for which category?' : 'Refund for which payment?'}</Text>
        <ScrollView style={styles.list} contentContainerStyle={{ paddingRight: spacing.stackGapSm }} nestedScrollEnabled>
          {byCategory
            ? categories.filter(k => !k.systemKey).map(k => row(k.id, categoryIcon(k.name, k.systemKey, k.icon), k.name, '', '', () => pick({ categoryId: k.id })))
            : payments.map(p => {
              const k = byId[p.categoryId];
              return row(p.id, categoryIcon(k?.name ?? '', k?.systemKey, k?.icon), merchantName(p.merchantRaw, p.direction), `${k?.name ?? ''} · ${day(p.occurredAt)}`.toUpperCase(),
                formatINR(p.amount).replace(/\.00$/, ''), () => pick({ categoryId: p.categoryId, occurredAt: p.occurredAt }));
            })}
        </ScrollView>
        {!byCategory && row('other', 'more-horiz', 'Not listed: pick a category', '', '', () => setByCategory(true))}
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
