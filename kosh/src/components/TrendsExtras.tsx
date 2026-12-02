import { Text, View } from 'react-native';
import { useKoshTheme } from '@/theme/theme';
import { spacing, typography } from '@/theme/tokens';
import { ExpandablePill } from '@/components/ExpandablePill';
import { useDatabase } from '@/db/provider';
import { setBudget } from '@/budgets/BudgetService';
import { monthKey } from '@/lib/month';
import { KoshButton } from '@/components/KoshButton';
import { rs } from '@/components/MonthDetailCard';
import type { BudgetSuggestion, Recurring } from '@/trends/TrendsService';

function Hint({ children }: { children: string }) {
  const c = useKoshTheme();
  return <Text style={[typography.bodyLg, { color: c.onSurfaceVariant }]}>{children}</Text>;
}

/** Targets a little under what each category usually costs; one tap sets it from this month on. */
export function BudgetSuggestions({ items, names }: { items: BudgetSuggestion[]; names: Record<string, string> }) {
  const c = useKoshTheme();
  const db = useDatabase();
  if (!items.length) return null;
  const trims = items.filter(x => !x.tight);
  const saving = trims.reduce((s, x) => s + x.usual - x.suggested, 0);
  const tight = items.length - trims.length;
  const hint = trims.length ? `Each is close to your leanest recent month. Sticking to them saves about ${rs(saving)} a month.`
    : 'Budgets far below what you spend are easy to give up on. A smaller step down sticks better.';
  return (
    <ExpandablePill title="BUDGETS" summary={tight ? `${tight} hard to keep` : `Save ${rs(saving)}/mo`} color={tight ? c.warning : undefined}>
      <Hint>{hint}</Hint>
      {items.map(s => (
        <View key={s.categoryId} style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.stackGapSm }}>
          <View style={{ flex: 1 }}>
            <Text numberOfLines={1} style={[typography.bodyLgSemibold, { color: c.onSurface }]}>{names[s.categoryId] ?? 'Unknown'}</Text>
            {s.tight ? (
              <Text style={[typography.labelCaps, { color: c.warning }]}>
                BUDGET {rs(s.current ?? 0)} · USUALLY {rs(s.usual)} · HARD TO KEEP
              </Text>
            ) : (
              <Text style={[typography.labelCaps, { color: c.onSurfaceVariant }]}>
                USUALLY {rs(s.usual)} · SAVES {rs(s.usual - s.suggested)}{s.current ? ` · NOW ${rs(s.current)}` : ''}
              </Text>
            )}
          </View>
          <KoshButton compact tonal label={`Set ${rs(s.suggested)}`}
            onPress={() => setBudget(s.categoryId, monthKey(new Date()), s.suggested, db).catch(e => console.error('budget save failed', e))} />
        </View>
      ))}
    </ExpandablePill>
  );
}

/** Payees charged about the same amount once a month: rent, subscriptions, regular transfers. */
export function RepeatPayments({ items }: { items: Recurring[] }) {
  const c = useKoshTheme();
  if (!items.length) return null;
  const total = items.reduce((s, r) => s + r.amount, 0);
  return (
    <ExpandablePill title="REPEATS" summary={`${items.length} a month`} value={rs(total)}>
      <Hint>{`About ${rs(total)} a month goes out on these.`}</Hint>
      {items.map(r => (
        <View key={r.key} accessible style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.stackGapSm }}>
          <View style={{ flex: 1 }}>
            <Text numberOfLines={1} style={[typography.bodyLg, { color: c.onSurface }]}>{r.sample}</Text>
            <Text style={[typography.labelCaps, { color: c.onSurfaceVariant }]}>
              {r.months} MONTHS · LAST {r.last.toLocaleDateString('en-IN', { day: 'numeric', month: 'short' }).toUpperCase()}
            </Text>
          </View>
          <Text style={[typography.bodyNote, { color: c.onSurface }]}>{rs(r.amount)}</Text>
        </View>
      ))}
    </ExpandablePill>
  );
}
