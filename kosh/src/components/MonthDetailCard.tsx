import { Pressable, Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import { useKoshTheme } from '@/theme/theme';
import { radius, spacing, typography } from '@/theme/tokens';
import { formatINR } from '@/format/currency';
import { merchantName } from '@/format/merchantName';
import { monthLabel } from '@/components/MonthlyBarChart';
import { monthLongLabel, shiftMonth } from '@/lib/month';
import { budgetLevel } from '@/budgets/BudgetService';
import { NO_FILTER } from '@/components/HistoryFilterSheet';
import { ExpandablePill } from '@/components/ExpandablePill';
import type { MonthDetail } from '@/trends/TrendsService';
import type Transaction from '@/db/models/Transaction';

export const rs = (p: number) => formatINR(Math.round(p / 100) * 100).replace(/\.00$/, ''); // whole rupees
const day = (d: Date) => d.toLocaleDateString('en-IN', { day: 'numeric', month: 'short' });

/**
 * The tapped month: total and stat pills at a glance; what's still due, where it went, top places and the biggest
 * spends each open from a pill. With `categoryId` it covers that one category, so the per-category breakdown is left out.
 */
export function MonthDetailCard({ month, detail: d, names, budgetOf, categoryId }: {
  month: string; detail: MonthDetail<Transaction>; names: Record<string, string>; budgetOf: (categoryId: string) => number | null; categoryId?: string;
}) {
  const c = useKoshTheme();
  const router = useRouter();
  // Every param is always sent: History keeps params between visits, so an unset one must be cleared explicitly.
  const open = (category?: string, merchant = '') => router.navigate({ pathname: '/history', params: { ...NO_FILTER, month, category: category ?? '', merchant } });
  const colors = [c.chart1, c.chart2, c.chart3, c.chart4, c.chart5];
  const prev = monthLabel(shiftMonth(month, -1));
  const levelColor = (spent: number, budget: number) => ({ ok: c.onSurfaceVariant, warning: c.warning, over: c.error })[budgetLevel(spent, budget)];
  // Glance row: short stat pills; the full sentence goes to the screen reader.
  type Stat = { text: string; say: string; color: string };
  const diff = (value: number, base: number, what: string): Stat | false => {
    const v = value - base;
    if (Math.abs(v) < 100) return { text: `= ${what}`, say: `about the same as ${what}`, color: c.onSurfaceVariant };
    const pct = Math.round(Math.abs(v) / base * 100);
    return { text: `${v > 0 ? '▲' : '▼'} ${rs(Math.abs(v))} vs ${what}`, say: `${rs(Math.abs(v))}, ${pct} percent, ${v > 0 ? 'more' : 'less'} than ${what}`, color: v > 0 ? c.error : c.credit };
  };
  const budget = categoryId ? budgetOf(categoryId) : null;
  // The current month is partial: compare it with last month up to the same day, and its forecast with the average.
  const stats = [
    d.total > 0 && { text: `${rs(d.perDay)}/day`, say: `${rs(d.perDay)} a day over ${d.count} ${d.count === 1 ? 'spend' : 'spends'}`, color: c.onSurfaceVariant },
    ...(d.prevToDate !== null ? [
      d.prevToDate > 0 && diff(d.total, d.prevToDate, `${prev} so far`),
      d.forecast !== null && { text: `→ ${rs(d.forecast)} by month end`, say: `On pace for ${rs(d.forecast)} by month end`, color: budget ? levelColor(d.forecast, budget) : c.onSurface },
      d.forecast !== null && d.avg !== null && diff(d.forecast, d.avg, 'avg'),
    ] : [
      d.prevTotal > 0 && diff(d.total, d.prevTotal, prev),
      d.avg !== null && diff(d.total, d.avg, 'avg'),
    ]),
    !!budget && { text: `${rs(d.total)} of ${rs(budget)}`, say: `${rs(d.total)} of a ${rs(budget)} budget`, color: levelColor(d.total, budget) },
    !categoryId && d.income > 0 && (d.income >= d.total
      ? { text: `Saved ${rs(d.income - d.total)}`, say: `${rs(d.income)} came in, saved ${rs(d.income - d.total)}`, color: c.credit }
      : { text: `${rs(d.total - d.income)} over income`, say: `${rs(d.income)} came in, ${rs(d.total - d.income)} more went out`, color: c.error }),
  ].filter((x): x is Stat => !!x);
  const label = [typography.labelCaps, { color: c.onSurfaceVariant }];
  const rows = categoryId ? [] : [...d.cats.map((x, i) => ({ ...x, name: names[x.id] ?? 'Unknown', color: colors[i] ?? c.chartOther, budget: budgetOf(x.id) })),
    ...(d.uncategorized > 0 ? [{ id: '', name: 'Uncategorized', amount: d.uncategorized, pct: d.uncategorized / d.total, delta: 0, color: c.outline, budget: null }] : [])];

  const row = { flexDirection: 'row' as const, alignItems: 'center' as const, gap: spacing.stackGapSm, paddingVertical: 4 };
  const amount = [typography.bodyNote, { color: c.onSurface }];
  const due = d.due?.items.length ? d.due : null;
  const top = rows[0], place = d.merchants[0], big = d.biggest[0];

  return (
    <View style={{ backgroundColor: c.surfaceContainerLowest, borderRadius: radius.card, padding: spacing.stackGapMd, gap: spacing.stackGapMd }}>
      <View style={{ gap: 4 }}>
        <Text style={label}>{monthLongLabel(month).toUpperCase()}{categoryId ? ` · ${(names[categoryId] ?? '').toUpperCase()}` : ''}</Text>
        <Text style={[typography.headlineMdMobile, { color: c.onSurface }]}>{rs(d.total)}</Text>
      </View>
      {stats.length > 0 && (
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: spacing.stackGapSm }}>
          {stats.map(x => (
            <View key={x.text} accessible accessibilityLabel={x.say} style={{ paddingHorizontal: 12, paddingVertical: 6, borderRadius: radius.chip, backgroundColor: c.surfaceContainer }}>
              <Text style={[typography.bodyNote, { color: x.color }]}>{x.text}</Text>
            </View>
          ))}
        </View>
      )}

      {d.total === 0 && !due && <Text style={[typography.bodyLg, { color: c.onSurfaceVariant }]}>No spending recorded this month.</Text>}

      <View style={{ gap: spacing.stackGapSm }}>
        {due && (
          <ExpandablePill title="STILL DUE" summary={`${due.items.length} ${due.items.length === 1 ? 'payment' : 'payments'}`} value={rs(due.total)}>
            <Text style={[typography.bodyLg, { color: c.onSurfaceVariant }]}>Repeat payments not made yet this month. They're part of the forecast.</Text>
            {due.items.map(x => (
              <View key={x.key} style={row}>
                <Text numberOfLines={1} style={[typography.bodyLg, { color: c.onSurface, flex: 1 }]}>{x.name}</Text>
                <Text style={amount}>{rs(x.amount)}</Text>
              </View>
            ))}
          </ExpandablePill>
        )}

        {top && (
          <ExpandablePill title="WHERE IT WENT" summary={top.name} value={`${Math.round(top.pct * 100)}%`}>
            {rows.map(x => (
              <Pressable key={x.id || 'review'} onPress={() => open(x.id)} accessibilityRole="button" accessibilityHint="Shows these transactions in History"
                accessibilityLabel={`${x.name}, ${rs(x.amount)}, ${Math.round(x.pct * 100)} percent${x.budget ? `, budget ${rs(x.budget)}` : ''}${x.delta ? `, ${rs(Math.abs(x.delta))} ${x.delta > 0 ? 'more' : 'less'} than ${prev}` : ''}`}
                style={{ gap: 4, paddingVertical: 4 }}>
                <View style={{ flexDirection: 'row', alignItems: 'baseline', gap: spacing.stackGapSm }}>
                  <Text numberOfLines={1} style={[typography.bodyLgSemibold, { color: c.onSurface, flex: 1 }]}>{x.name}</Text>
                  {!!x.delta && <Text style={[typography.bodyNote, { color: x.delta > 0 ? c.error : c.credit }]}>{x.delta > 0 ? '▲' : '▼'} {rs(Math.abs(x.delta))}</Text>}
                  <Text style={amount}>{rs(x.amount)}</Text>
                </View>
                <View style={{ height: 6, borderRadius: 3, backgroundColor: c.surfaceContainerHighest }}>
                  <View style={{ height: 6, borderRadius: 3, width: `${Math.max(2, x.pct * 100)}%`, backgroundColor: x.color }} />
                </View>
                {!!x.budget && <Text style={[typography.labelCaps, { color: levelColor(x.amount, x.budget) }]}>{rs(x.amount)} OF {rs(x.budget)} BUDGET</Text>}
              </Pressable>
            ))}
          </ExpandablePill>
        )}

        {place && (
          <ExpandablePill title="TOP PLACES" summary={place.name} value={rs(place.total)}>
            {d.merchants.map(m => (
              <Pressable key={m.key} onPress={() => open(categoryId, m.key)} accessibilityRole="button" accessibilityHint="Shows these payments in History"
                accessibilityLabel={`${m.name}, ${rs(m.total)} over ${m.count} ${m.count === 1 ? 'payment' : 'payments'}`} style={row}>
                <View style={{ flex: 1 }}>
                  <Text numberOfLines={1} style={[typography.bodyLg, { color: c.onSurface }]}>{m.name}</Text>
                  <Text style={label}>{m.count} {m.count === 1 ? 'PAYMENT' : 'PAYMENTS'}</Text>
                </View>
                <Text style={amount}>{rs(m.total)}</Text>
              </Pressable>
            ))}
          </ExpandablePill>
        )}

        {big && (
          <ExpandablePill title="BIGGEST SPENDS" summary={merchantName(big.merchantRaw, big.direction)} value={rs(big.amount)}>
            {d.biggest.map(t => (
              <Pressable key={t.id} onPress={() => open(categoryId ?? (t.status === 'categorized' ? t.categoryId : ''))} accessibilityRole="button" accessibilityHint="Shows this month's transactions in History" style={row}>
                <View style={{ flex: 1 }}>
                  <Text numberOfLines={1} style={[typography.bodyLg, { color: c.onSurface }]}>{merchantName(t.merchantRaw, t.direction)}</Text>
                  <Text numberOfLines={1} style={label}>{day(t.occurredAt)}{t.note ? ` · ${t.note}` : ''}</Text>
                </View>
                <Text style={amount}>{rs(t.amount)}</Text>
              </Pressable>
            ))}
          </ExpandablePill>
        )}
      </View>
    </View>
  );
}
