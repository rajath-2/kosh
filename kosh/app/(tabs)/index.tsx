import { Pressable, RefreshControl, ScrollView, Text, View } from 'react-native';
import { usePullToRefresh } from '@/hooks/usePullToRefresh';
import { MaterialIcons } from '@expo/vector-icons';
import { BudgetBars } from '@/components/BudgetBars';
import { ManualEntryFab } from '@/components/ManualEntryFab';
import { SplitBillFab } from '@/components/SplitBillFab';
import { SpendDonut } from '@/components/SpendDonut';
import { NeedsReviewBanner } from '@/components/NeedsReviewBanner';
import { UpdateBanner } from '@/components/UpdateBanner';
import { HomeNotices } from '@/components/HomeNotices';
import { RepaymentCard } from '@/components/RepaymentCard';
import { AccountCard } from '@/components/AccountCard';
import { OwedCard } from '@/components/OwedCard';
import { useOwnAccounts } from '@/hooks/useOwnAccounts';
import { useMonthBalance } from '@/hooks/useMonthBalance';
import { RecentActivity } from '@/components/RecentActivity';
import { useFabsOnScroll } from '@/hooks/useFabsOnScroll';
import { useMonthTotals } from '@/hooks/useMonthTotals';
import { monthKey, shiftMonth } from '@/lib/month';
import { useKoshTheme } from '@/theme/theme';
import { spacing, typography } from '@/theme/tokens';

const label = (key: string) => {
  const [y, m] = key.split('-').map(Number);
  return new Date(y, m - 1, 1).toLocaleString('en-IN', { month: 'long', year: 'numeric' });
};

export default function HomeScreen() {
  const c = useKoshTheme();
  const t = useMonthTotals();
  const accounts = useOwnAccounts();
  const pull = usePullToRefresh();
  const fabs = useFabsOnScroll();
  const bal = useMonthBalance(accounts, t.month);
  const atCurrent = t.month >= monthKey(new Date()); // can't browse into the future
  return (
    <View style={{ flex: 1, backgroundColor: c.background }}>
      <ScrollView contentContainerStyle={{ padding: spacing.containerPadding, gap: spacing.stackGapMd, paddingBottom: 96 }} onScroll={fabs.onScroll} scrollEventThrottle={32}
        refreshControl={<RefreshControl {...pull} colors={[c.primary]} progressBackgroundColor={c.surfaceContainer} />}>
        <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
          <Pressable accessibilityLabel="Previous month" onPress={() => t.setMonth(shiftMonth(t.month, -1))}>
            <MaterialIcons name="chevron-left" size={28} color={c.onSurface} />
          </Pressable>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.stackGapSm }}>
            <MaterialIcons name="calendar-today" size={20} color={c.onSurfaceVariant} />
            <Text style={[typography.headlineMdMobile, { color: c.onSurface }]}>{label(t.month)}</Text>
          </View>
          <Pressable accessibilityLabel="Next month" disabled={atCurrent} onPress={() => t.setMonth(shiftMonth(t.month, 1))}>
            <MaterialIcons name="chevron-right" size={28} color={atCurrent ? c.outlineVariant : c.onSurface} />
          </Pressable>
        </View>
        <SpendDonut slices={t.slices} totalSpent={t.totalSpent} remaining={t.remaining} balance={bal?.balance} balancePeak={bal?.peak} />
        <HomeNotices />
        <UpdateBanner />
        <NeedsReviewBanner count={t.needsReviewCount} />
        <AccountCard accounts={accounts} />
        <RepaymentCard />
        <OwedCard />
        <BudgetBars categories={t.categories} totals={t.budgetByCat} />
        <RecentActivity txns={t.recentActivity} categoryById={t.categoryById} />
      </ScrollView>
      {fabs.shown && <SplitBillFab />}
      {fabs.shown && <ManualEntryFab />}
    </View>
  );
}
