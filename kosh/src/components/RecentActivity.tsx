import { useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import type Transaction from '@/db/models/Transaction';
import type Category from '@/db/models/Category';
import { TransactionRow } from '@/components/TransactionRow';
import { CategoryPickerSheet } from '@/components/CategoryPickerSheet';
import { UnparsedFillSheet } from '@/components/UnparsedFillSheet';
import { MORE_HINT, useTransactionMore } from '@/components/TransactionMoreMenu';
import { useKoshTheme } from '@/theme/theme';
import { spacing, typography } from '@/theme/tokens';

export function RecentActivity({ txns, categoryById }: { txns: Transaction[]; categoryById: Record<string, Category> }) {
  const c = useKoshTheme();
  const router = useRouter();
  const [fillId, setFillId] = useState<string | null>(null);
  const [pickId, setPickId] = useState<string | null>(null);
  const moreMenu = useTransactionMore(categoryById);
  const usage: Record<string, number> = {};
  for (const t of txns) usage[t.categoryId] = (usage[t.categoryId] ?? 0) + 1;
  return (
    <View style={{ gap: spacing.stackGapSm }}>
      <Text style={[typography.headlineMdMobile, { color: c.onSurface }]}>Recent Activity</Text>
      {txns.length === 0 && <Text style={[typography.bodyLg, { color: c.onSurfaceVariant }]}>No transactions this month.</Text>}
      {txns.map(t => {
        const row = <TransactionRow txn={t} category={categoryById[t.categoryId]} dated />;
        // Same as History: linked rows (paired transfers, bill splits) are system-managed and not recategorized; long press still opens More.
        const categorize = t.linkedTransactionId ? undefined : () => (t.isUnparsed ? setFillId(t.id) : setPickId(t.id));
        return (
          <Pressable key={t.id} accessibilityRole={categorize ? 'button' : undefined} accessibilityHint={MORE_HINT} onPress={categorize} onLongPress={() => moreMenu.open(t)}>{row}</Pressable>
        );
      })}
      <Pressable accessibilityRole="button" onPress={() => router.navigate('/history')} style={{ padding: spacing.stackGapSm, alignItems: 'center' }}>
        <Text style={[typography.bodyLgSemibold, { color: c.primary }]}>View All Transactions</Text>
      </Pressable>
      <UnparsedFillSheet txnId={fillId} onClose={() => setFillId(null)} onSaved={id => { setFillId(null); setPickId(id); }} />
      <CategoryPickerSheet txnId={pickId} usage={usage} onClose={() => setPickId(null)} />
      {moreMenu.sheets}
    </View>
  );
}
