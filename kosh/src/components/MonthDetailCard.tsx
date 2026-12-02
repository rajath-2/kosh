import { Pressable, Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import { useKoshTheme } from '@/theme/theme';
import { radius, spacing, typography } from '@/theme/tokens';
import { formatINR } from '@/format/currency';
import { merchantName } from '@/format/merchantName';
import { monthLabel } from '@/components/MonthlyBarChart';
import { monthLongLabel, shiftMonth } from '@/lib/month';
import { budgetLevel } from '@/budgets/BudgetService';
import type { MonthDetail } from '@/trends/TrendsService';
import type Transaction from '@/db/models/Transaction';

export const rs = (p: number) => formatINR(Math.round(p / 100) * 100).replace(/\.00$/, ''); // whole rupees
const day = (d: Date) => d.toLocaleDateString('en-IN', { day: 'numeric', month: 'short' });

/**
 * The tapped month in depth: how it compares, where it went, budgets, and the biggest single spends.
 * With `categoryId` the detail is for that one category, so the per-category breakdown is left out.
 */
export function MonthDetailCard({ month, detail: d, names, budgetOf, categoryId }: {
  month: string; detail: MonthDetail<Transaction>; names: Record<string, string>; budgetOf: (categoryId: string) => number | null; categoryId?: string;
}) {
  const c = useKoshTheme();
  const router = useRouter();
  const open = (category?: string) => router.navigate({ pathname: '/history', params: { month, category: category ?? '' } });
  const colors = [c.chart1, c.chart2, c.chart3, c.chart4, c.chart5];
  const prev = monthLabel(shiftMonth(month, -1));
  const levelColor = (spent: number, budget: number) => ({ ok: c.onSurfaceVariant, warning: c.warning, over: c.error })[budgetLevel(spent, budget)];
  const vs = (value: number, base: number, what: string, lead = '') => {
    const diff = value - base;
    if (Math.abs(diff) < 100) return { text: `${lead}Same as ${what}`, color: c.onSurfaceVariant };
    return { text: `${lead}${rs(Math.abs(diff))} ${diff > 0 ? 'more' : 'less'} than ${what} (${diff > 0 ? '+' : '−'}${Math.round(Math.abs(diff) / base * 100)}%)`, color: diff > 0 ? c.error : c.credit };
  };
  const budget = categoryId ? budgetOf(categoryId) : null;
  // The current month is partial: compare it with last month up to the same day, and its forecast with the average.
  const lines = d.prevToDate !== null ? [
    d.prevToDate > 0 && vs(d.total, d.prevToDate, `${prev} by this date`),
    d.forecast !== null && { text: `On pace for ${rs(d.forecast)} by month end`, color: budget ? levelColor(d.forecast, budget) : c.onSurfaceVariant },
    d.forecast !== null && d.avg !== null && vs(d.forecast, d.avg, 'your average', "That's "),
  ] : [
    d.prevTotal > 0 && vs(d.total, d.prevTotal, prev),
    d.avg !== null && vs(d.total, d.avg, 'your average'),
  ];
  lines.push(
    !!budget && { text: `${rs(d.total)} of ${rs(budget)} budget`, color: levelColor(d.total, budget) },
    !categoryId && d.income > 0 && { text: `In ${rs(d.income)} · ${d.income >= d.total ? `saved ${rs(d.income - d.total)}` : `${rs(d.total - d.income)} more out than in`}`, color: d.income >= d.total ? c.credit : c.error },
  );
  const shown = lines.filter(x => !!x);
  const label = [typography.labelCaps, { color: c.onSurfaceVariant }];
  const rows = categoryId ? [] : [...d.cats.map((x, i) => ({ ...x, name: names[x.id] ?? 'Unknown', color: colors[i] ?? c.chartOther, budget: budgetOf(x.id) })),
    ...(d.uncategorized > 0 ? [{ id: '', name: 'Uncategorized', amount: d.uncategorized, pct: d.uncategorized / d.total, delta: 0, color: c.outline, budget: null }] : [])];

  return (
    <View style={{ backgroundColor: c.surfaceContainerLowest, borderRadius: radius.card, padding: spacing.stackGapMd, gap: spacing.stackGapMd }}>
      <View style={{ gap: 4 }}>
        <Text style={label}>{monthLongLabel(month).toUpperCase()}{categoryId ? ` · ${(names[categoryId] ?? '').toUpperCase()}` : ''}</Text>
        <Text style={[typography.headlineMdMobile, { color: c.onSurface }]}>{rs(d.total)}</Text>
        {d.total > 0 && <Text style={[typography.bodyLg, { color: c.onSurfaceVariant }]}>{rs(d.perDay)} a day · {d.count} {d.count === 1 ? 'spend' : 'spends'}</Text>}
        {shown.map(x => <Text key={x.text} style={[typography.bodyLg, { color: x.color }]}>{x.text}</Text>)}
      </View>

      {d.total === 0 && <Text style={[typography.bodyLg, { color: c.onSurfaceVariant }]}>No spending recorded this month.</Text>}

      {rows.length > 0 && (
        <View style={{ gap: spacing.stackGapSm }}>
          <Text style={label}>WHERE IT WENT</Text>
          {rows.map(x => (
            <Pressable key={x.id || 'review'} onPress={() => open(x.id)} accessibilityRole="button" accessibilityHint="Shows these transactions in History"
              accessibilityLabel={`${x.name}, ${rs(x.amount)}, ${Math.round(x.pct * 100)} percent${x.budget ? `, budget ${rs(x.budget)}` : ''}${x.delta ? `, ${rs(Math.abs(x.delta))} ${x.delta > 0 ? 'more' : 'less'} than ${prev}` : ''}`}
              style={{ gap: 4, paddingVertical: 4 }}>
              <View style={{ flexDirection: 'row', alignItems: 'baseline', gap: spacing.stackGapSm }}>
                <Text numberOfLines={1} style={[typography.bodyLgSemibold, { color: c.onSurface, flex: 1 }]}>{x.name}</Text>
                {!!x.delta && <Text style={[typography.bodyNote, { color: x.delta > 0 ? c.error : c.credit }]}>{x.delta > 0 ? '▲' : '▼'} {rs(Math.abs(x.delta))}</Text>}
                <Text style={[typography.bodyNote, { color: c.onSurface }]}>{rs(x.amount)}</Text>
              </View>
              <View style={{ height: 6, borderRadius: 3, backgroundColor: c.surfaceContainerHighest }}>
                <View style={{ height: 6, borderRadius: 3, width: `${Math.max(2, x.pct * 100)}%`, backgroundColor: x.color }} />
              </View>
              {!!x.budget && <Text style={[typography.labelCaps, { color: levelColor(x.amount, x.budget) }]}>{rs(x.amount)} OF {rs(x.budget)} BUDGET</Text>}
            </Pressable>
          ))}
        </View>
      )}

      {d.merchants.length > 0 && (
        <View style={{ gap: spacing.stackGapSm }}>
          <Text style={label}>TOP PLACES</Text>
          {d.merchants.map(m => (
            <View key={m.key} accessible accessibilityLabel={`${m.name}, ${rs(m.total)} over ${m.count} ${m.count === 1 ? 'payment' : 'payments'}`}
              style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.stackGapSm }}>
              <View style={{ flex: 1 }}>
                <Text numberOfLines={1} style={[typography.bodyLg, { color: c.onSurface }]}>{m.name}</Text>
                <Text style={label}>{m.count} {m.count === 1 ? 'PAYMENT' : 'PAYMENTS'}</Text>
              </View>
              <Text style={[typography.bodyNote, { color: c.onSurface }]}>{rs(m.total)}</Text>
            </View>
          ))}
        </View>
      )}

      {d.biggest.length > 0 && (
        <View style={{ gap: spacing.stackGapSm }}>
          <Text style={label}>BIGGEST SPENDS</Text>
          {d.biggest.map(t => (
            <Pressable key={t.id} onPress={() => open(categoryId ?? (t.status === 'categorized' ? t.categoryId : ''))} accessibilityRole="button" accessibilityHint="Shows this month's transactions in History"
              style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.stackGapSm, paddingVertical: 2 }}>
              <View style={{ flex: 1 }}>
                <Text numberOfLines={1} style={[typography.bodyLg, { color: c.onSurface }]}>{merchantName(t.merchantRaw, t.direction)}</Text>
                <Text numberOfLines={1} style={label}>{day(t.occurredAt)}{t.note ? ` · ${t.note}` : ''}</Text>
              </View>
              <Text style={[typography.bodyNote, { color: c.onSurface }]}>{rs(t.amount)}</Text>
            </Pressable>
          ))}
        </View>
      )}
    </View>
  );
}
