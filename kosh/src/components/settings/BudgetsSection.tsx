import { useEffect, useState } from 'react';
import { Switch, Text, TextInput, View } from 'react-native';
import { useKoshTheme } from '@/theme/theme';
import { spacing, typography } from '@/theme/tokens';
import { useCategories } from '@/hooks/useCategories';
import { useDatabase } from '@/db/provider';
import { monthKey } from '@/lib/month';
import { budgetFor, setBudget } from '@/budgets/BudgetService';
import { toPaise } from '@/format/currency';
import type Budget from '@/db/models/Budget';
import { areBillRemindersOn, setBillRemindersOn } from '@/reminders/billReminders';
import { styles, switchColors } from './common';

export function BudgetsSection() {
  const c = useKoshTheme();
  const db = useDatabase();
  const { pickable } = useCategories();
  const [budgets, setBudgets] = useState<Budget[]>([]);
  useEffect(() => {
    const sub = db.get<Budget>('budgets').query().observeWithColumns(['amount', 'month']).subscribe(setBudgets);
    return () => sub.unsubscribe();
  }, [db]);
  const [bump, setBump] = useState(0); // remount a field to re-show the effective value after a cleared/invalid edit
  const [remind, setRemind] = useState(true);
  useEffect(() => { areBillRemindersOn().then(setRemind).catch(e => console.error('reminder setting read failed', e)); }, []);
  const toggleRemind = (on: boolean) => { setRemind(on); setBillRemindersOn(on, db).catch(e => console.error('reminder setting save failed', e)); };
  const month = monthKey(new Date());
  return (
    <View style={{ gap: spacing.stackGapSm }}>
      <Text style={[typography.labelCaps, { color: c.onSurfaceVariant }]}>MONTHLY BUDGETS (₹)</Text>
      {pickable.map(cat => {
        const cur = budgetFor(budgets, cat.id, month);
        return (
          <View key={`${cat.id}-${cur}-${bump}`} style={[styles.row, { backgroundColor: c.surfaceContainer }]}>
            <Text style={[typography.bodyLg, { color: c.onSurface }]}>{cat.name}</Text>
            <TextInput
              keyboardType="numeric" placeholder="No budget" placeholderTextColor={c.onSurfaceVariant}
              defaultValue={cur ? String(cur / 100) : ''} style={{ color: c.onSurface, minWidth: 100, textAlign: 'right' }}
              onEndEditing={e => {
                const text = e.nativeEvent.text.trim();
                if (text === '') { setBump(b => b + 1); return; } // empty = no change; only an explicit 0 sets 0
                const paise = toPaise(text);
                if (!Number.isFinite(paise) || paise < 0) { setBump(b => b + 1); return; }
                if (paise !== (cur ?? 0)) setBudget(cat.id, month, paise, db).catch(err => console.error('budget save failed', err));
              }}
            />
          </View>
        );
      })}
      <View style={[styles.row, { backgroundColor: c.surfaceContainer }]}>
        <View style={styles.rowLabel}>
          <Text style={[typography.bodyLg, { color: c.onSurface }]}>Bill reminders</Text>
          <Text style={[typography.bodyLg, { color: c.onSurfaceVariant }]}>The day before a payment you make every month is due</Text>
        </View>
        <Switch {...switchColors(c, remind)} value={remind} onValueChange={toggleRemind} accessibilityLabel="Bill reminders" />
      </View>
    </View>
  );
}
