import { ScrollView, Pressable, Text, View } from 'react-native';
import { MaterialIcons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import { useKoshTheme } from '@/theme/theme';
import { spacing, typography } from '@/theme/tokens';
import { formatINR } from '@/format/currency';
import { categoryIcon } from '@/format/categoryIcon';
import type Category from '@/db/models/Category';
import { budgetLevel, budgetProgress } from '@/budgets/BudgetService';

const short = (p: number) => formatINR(p).replace(/\.00$/, '');

/** Pure view: Home's live observer (useMonthTotals) supplies per-category spent/budget. */
export function BudgetBars({ categories, totals }: { categories: Category[]; totals: { [categoryId: string]: { spent: number; budget: number } } }) {
  const c = useKoshTheme();
  const router = useRouter();
  const items = categories.filter(cat => totals[cat.id]);
  if (items.length === 0) return null; // no budgets set: Home shows no section at all
  return (<>
    <Text style={[typography.headlineMdMobile, { color: c.onSurface }]}>Category Budgets</Text>
    <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: spacing.stackGapSm }}>
      {items.map(cat => {
        const { spent, budget } = totals[cat.id];
        const { pct } = budgetProgress(spent, budget);
        const level = budgetLevel(spent, budget);
        const fill = level === 'over' ? c.error : level === 'warning' ? c.warning : cat.systemKey === 'money_sent' ? c.secondary : c.primary;
        return (
          <Pressable key={cat.id} onPress={() => router.navigate('/settings')} style={{ width: 180, padding: spacing.stackGapSm, borderRadius: 12, backgroundColor: c.surfaceContainerLow, gap: 6 }}>
            <MaterialIcons name={categoryIcon(cat.name, cat.systemKey, cat.icon)} size={20} color={c.onSurfaceVariant} />
            <Text style={[typography.bodyLg, { color: c.onSurface }]}>{cat.name}</Text>
            <Text style={[typography.bodyLg, { color: c.onSurfaceVariant }]}>{short(spent)} / {short(budget)}</Text>
            <View style={{ height: 8, borderRadius: 4, backgroundColor: c.surfaceContainerHighest }}>
              <View style={{ height: 8, borderRadius: 4, width: `${pct}%`, backgroundColor: fill }} />
            </View>
          </Pressable>
        );
      })}
    </ScrollView>
  </>);
}
