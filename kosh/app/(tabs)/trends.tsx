import { useMemo, useState } from 'react';
import { ScrollView, Text, View } from 'react-native';
import { MonthlyBarChart } from '@/components/MonthlyBarChart';
import { CategoryLineChart } from '@/components/CategoryLineChart';
import { MonthDetailCard } from '@/components/MonthDetailCard';
import { BudgetSuggestions, RepeatPayments } from '@/components/TrendsExtras';
import { useTrends } from '@/hooks/useTrends';
import { activeMonths, categorySeries, monthDetail, recurringPayments, suggestBudgets } from '@/trends/TrendsService';
import { monthlySpend } from '@/totals/totals';
import { budgetFor } from '@/budgets/BudgetService';
import { monthKey } from '@/lib/month';
import { useKoshTheme } from '@/theme/theme';
import { radius, spacing, typography } from '@/theme/tokens';
import { KoshChip } from '@/components/KoshChip';
import { useCategories } from '@/hooks/useCategories';

export default function TrendsScreen() {
  const c = useKoshTheme();
  const { now, months: trailing, txns, categories, budgets, loaded } = useTrends();
  const { categories: ordered, pickable } = useCategories(); // the user's order from Settings → Categories
  const [tab, setTab] = useState('all');
  const [picked, setPicked] = useState<string | null>(null);
  const palette = [c.chart1, c.chart2, c.chart3, c.chart4, c.chart5];

  const d = useMemo(() => {
    const keys = Object.fromEntries(categories.map(x => [x.id, x.systemKey ?? undefined]));
    const months = activeMonths(trailing, txns);
    const rank = new Map(ordered.map((x, i) => [x.id, i]));
    const user = categories.filter(x => !x.systemKey).sort((a, b) => (rank.get(a.id) ?? Infinity) - (rank.get(b.id) ?? Infinity));
    const cats = user.map(x => ({ id: x.id, name: x.name, values: categorySeries(txns, x.id, months, keys) }));
    const names = Object.fromEntries(categories.map(x => [x.id, x.name]));
    const moneySent = categories.find(x => x.systemKey === 'money_sent');
    return { keys, months, cats, names, moneySent, recurring: recurringPayments(txns, keys) };
  }, [txns, categories, ordered, trailing]);
  const { months, keys } = d;

  // Reset if the selected category was deleted; Money Sent is the system category of that name.
  const tabs = [{ id: 'all', name: 'All' }, ...d.cats, ...(d.moneySent ? [{ id: d.moneySent.id, name: 'Money Sent' }] : [])];
  const selected = tabs.some(x => x.id === tab) ? tab : 'all';
  const all = selected === 'all';
  const month = picked && months.includes(picked) ? picked : months[months.length - 1];
  const thisMonth = monthKey(now);
  const budgetOf = (id: string, m: string) => { const b = budgetFor(budgets, id, m); return b && b > 0 ? b : null; };

  const bars = all ? months.map(m => monthlySpend(txns, m, keys)) : categorySeries(txns, selected, months, keys);
  const detail = useMemo(() => {
    const rows = all ? txns : txns.filter(t => t.categoryId === selected && t.status === 'categorized'); // per-category rules
    return monthDetail(rows, month, months, now, keys);
  }, [txns, all, selected, month, months, now, keys]);
  const suggestions = useMemo(
    () => suggestBudgets(txns, pickable.map(x => x.id), months, now, keys, id => budgetFor(budgets, id, thisMonth)),
    [txns, pickable, months, now, keys, budgets, thisMonth]);

  const catSeries = (ids: typeof d.cats) => ids.map((x, i) => ({ id: x.id, values: x.values, color: palette[i % palette.length] }));
  // The biggest categories, shown in the user's order (d.cats is already ordered).
  const total = (x: (typeof d.cats)[number]) => x.values.reduce((s, v) => s + v, 0);
  const biggest = new Set([...d.cats].sort((a, b) => total(b) - total(a)).slice(0, palette.length).map(x => x.id));
  const top = d.cats.filter(x => biggest.has(x.id) && total(x) > 0);
  const card = { backgroundColor: c.surfaceContainerLowest, borderRadius: radius.card, padding: spacing.stackGapMd };

  return (
    <ScrollView style={{ flex: 1, backgroundColor: c.background }} contentContainerStyle={{ padding: spacing.containerPadding, gap: spacing.stackGapMd }}>
      <Text style={[typography.headlineMdMobile, { color: c.onSurface }]}>Trends</Text>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: spacing.stackGapSm }}>
        {tabs.map(x => (
          <KoshChip key={x.id} label={x.name} selected={selected === x.id} onPress={() => setTab(x.id)} />
        ))}
      </ScrollView>

      <View style={card}>
        <MonthlyBarChart months={months} values={bars} color={selected === d.moneySent?.id ? c.secondary : c.primary} selected={month} onSelect={setPicked} />
      </View>
      {all && top.length > 0 && (
        <View style={[card, { gap: spacing.stackGapSm }]}>
          <CategoryLineChart months={months} series={catSeries(top)} />
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: spacing.stackGapSm }}>
            {catSeries(top).map((s, i) => (
              <View key={s.id} style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
                <View style={{ width: 10, height: 10, borderRadius: 5, backgroundColor: s.color }} />
                <Text style={[typography.labelCaps, { color: c.onSurfaceVariant }]}>{top[i].name}</Text>
              </View>
            ))}
          </View>
        </View>
      )}
      {loaded && <MonthDetailCard month={month} detail={detail} names={d.names} budgetOf={id => budgetOf(id, month)} categoryId={all ? undefined : selected} />}

      {all && loaded && <BudgetSuggestions items={suggestions} names={d.names} />}
      {all && loaded && <RepeatPayments items={d.recurring} />}
    </ScrollView>
  );
}
