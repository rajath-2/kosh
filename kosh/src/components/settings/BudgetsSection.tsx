import { useEffect, useState } from 'react';
import { Text, TextInput, View } from 'react-native';
import { useKoshTheme } from '@/theme/theme';
import { spacing, typography } from '@/theme/tokens';
import { useCategories } from '@/hooks/useCategories';
import { useDatabase } from '@/db/provider';
import { monthKey } from '@/lib/month';
import { budgetFor, setBudget } from '@/budgets/BudgetService';
import type Budget from '@/db/models/Budget';
import { styles } from './common';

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
                const rupees = Number(text);
                if (!Number.isFinite(rupees) || rupees < 0) { setBump(b => b + 1); return; }
                const paise = Math.round(rupees * 100);
                if (paise !== (cur ?? 0)) setBudget(cat.id, month, paise, db).catch(err => console.error('budget save failed', err));
              }}
            />
          </View>
        );
      })}
    </View>
  );
}
