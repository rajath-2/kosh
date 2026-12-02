import { useEffect, useMemo, useState } from 'react';
import { Pressable, ScrollView, Text, View } from 'react-native';
import { MaterialIcons } from '@expo/vector-icons';
import { MonthlyBarChart } from '@/components/MonthlyBarChart';
import { CategoryLineChart } from '@/components/CategoryLineChart';
import { useTrends } from '@/hooks/useTrends';
import { categorySeries, monthlyTotals } from '@/trends/TrendsService';
import { biggestChange, generateInsight, notedSpends, offlineInsight } from '@/insights/InsightService';
import { monthKey } from '@/lib/month';
import { useKoshTheme } from '@/theme/theme';
import { radius, spacing, typography } from '@/theme/tokens';
import { KoshChip } from '@/components/KoshChip';
import { useCategories } from '@/hooks/useCategories';

const MONEY_SENT = 'money_sent';

export default function TrendsScreen() {
  const c = useKoshTheme();
  const { now, months, txns, categories, loaded } = useTrends();
  const { categories: ordered } = useCategories(); // the user's order from Settings → Categories
  const [tab, setTab] = useState('all');
  const palette = [c.chart1, c.chart2, c.chart3, c.chart4, c.chart5];

  const d = useMemo(() => {
    const keys = Object.fromEntries(categories.map(x => [x.id, x.systemKey ?? undefined]));
    const rank = new Map(ordered.map((x, i) => [x.id, i]));
    const user = categories.filter(x => !x.systemKey).sort((a, b) => (rank.get(a.id) ?? Infinity) - (rank.get(b.id) ?? Infinity));
    const totals = monthlyTotals(txns, months.length, now, keys);
    const cats = user.map(x => ({ id: x.id, name: x.name, values: categorySeries(txns, x.id, months, keys) }));
    const insightMonths = months.slice(-3).map(m => ({ month: m, total: totals[m].total }));
    const names = Object.fromEntries(categories.map(x => [x.id, x.name]));
    const notes = notedSpends(txns, months[months.length - 1], names, monthKey);
    return { totals, cats, insightMonths, change: biggestChange(cats), notes };
  }, [txns, categories, ordered, months, now]);

  // Reset if the selected category was deleted.
  const selected = tab === 'all' || tab === MONEY_SENT || d.cats.some(x => x.id === tab) ? tab : 'all';
  const totalList = months.map(m => d.totals[m].total);
  const [insight, setInsight] = useState<string | null>(null);
  const latest = months[months.length - 1];
  const changeKey = d.change ? `${d.change.name}${d.change.delta}` : '';
  const inputKey = JSON.stringify([d.insightMonths, changeKey, d.notes]); // stable: effect re-runs only when inputs actually change
  useEffect(() => {
    if (!loaded) return; // skip the empty first emission
    let live = true;
    generateInsight(latest, d.insightMonths, d.change, d.notes).then(t => live && setInsight(t));
    return () => { live = false; };
  }, [loaded, latest, inputKey]);

  const catSeries = (ids: typeof d.cats) => ids.map((x, i) => ({ id: x.id, values: x.values, color: palette[i % palette.length] }));
  // The biggest categories, shown in the user's order (d.cats is already ordered).
  const total = (x: (typeof d.cats)[number]) => x.values.reduce((s, v) => s + v, 0);
  const biggest = new Set([...d.cats].sort((a, b) => total(b) - total(a)).slice(0, palette.length).map(x => x.id));
  const top = d.cats.filter(x => biggest.has(x.id));
  const one = d.cats.find(x => x.id === selected);
  const tabs = [{ id: 'all', name: 'All' }, ...d.cats, { id: MONEY_SENT, name: 'Money Sent' }];
  const legend = selected === 'all' ? catSeries(top) : [];

  return (
    <ScrollView style={{ flex: 1, backgroundColor: c.background }} contentContainerStyle={{ padding: spacing.containerPadding, gap: spacing.stackGapMd }}>
      <Text style={[typography.headlineMdMobile, { color: c.onSurface }]}>Trends</Text>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: spacing.stackGapSm }}>
        {tabs.map(x => (
          <KoshChip key={x.id} label={x.name} selected={selected === x.id} onPress={() => setTab(x.id)} />
        ))}
      </ScrollView>

      {(selected === 'all' || selected === MONEY_SENT) && (
        <View style={{ backgroundColor: c.surfaceContainerLowest, borderRadius: radius.card, padding: spacing.stackGapMd }}>
          <MonthlyBarChart months={months} values={months.map(m => d.totals[m][selected === MONEY_SENT ? 'moneySent' : 'total'])} color={selected === MONEY_SENT ? c.chart5 : c.chart1} />
        </View>
      )}
      {selected === 'all' && top.length > 0 && (
        <View style={{ backgroundColor: c.surfaceContainerLowest, borderRadius: radius.card, padding: spacing.stackGapMd, gap: spacing.stackGapSm }}>
          <CategoryLineChart months={months} series={catSeries(top)} />
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: spacing.stackGapSm }}>
            {legend.map((s, i) => (
              <View key={s.id} style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
                <View style={{ width: 10, height: 10, borderRadius: 5, backgroundColor: s.color }} />
                <Text style={[typography.labelCaps, { color: c.onSurfaceVariant }]}>{top[i].name}</Text>
              </View>
            ))}
          </View>
        </View>
      )}
      {one && (
        <View style={{ backgroundColor: c.surfaceContainerLowest, borderRadius: radius.card, padding: spacing.stackGapMd }}>
          <CategoryLineChart months={months} series={[{ id: one.id, values: one.values, color: c.chart1 }]} />
        </View>
      )}

      <View style={{ flexDirection: 'row', gap: 12, backgroundColor: c.secondaryContainer, borderRadius: radius.card, padding: spacing.stackGapMd }}>
        <MaterialIcons name="lightbulb" size={24} color={c.onSecondaryContainer} />
        <Text style={[typography.bodyLg, { color: c.onSecondaryContainer, flex: 1 }]}>{insight ?? offlineInsight(d.change)}</Text>
      </View>
    </ScrollView>
  );
}
