import { Pressable, Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import type Transaction from '@/db/models/Transaction';
import type Category from '@/db/models/Category';
import { TransactionRow } from '@/components/TransactionRow';
import { useKoshTheme } from '@/theme/theme';
import { spacing, typography } from '@/theme/tokens';

export function RecentActivity({ txns, categoryById }: { txns: Transaction[]; categoryById: Record<string, Category> }) {
  const c = useKoshTheme();
  const router = useRouter();
  return (
    <View style={{ gap: spacing.stackGapSm }}>
      <Text style={[typography.headlineMdMobile, { color: c.onSurface }]}>Recent Activity</Text>
      {txns.length === 0 && <Text style={[typography.bodyLg, { color: c.onSurfaceVariant }]}>No transactions this month.</Text>}
      {txns.map(t => <TransactionRow key={t.id} txn={t} category={categoryById[t.categoryId]} />)}
      <Pressable accessibilityRole="button" onPress={() => router.navigate('/history')} style={{ padding: spacing.stackGapSm, alignItems: 'center' }}>
        <Text style={[typography.bodyLgSemibold, { color: c.primary }]}>View All Transactions</Text>
      </Pressable>
    </View>
  );
}
