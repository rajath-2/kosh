import { useState } from 'react';
import { Alert, Pressable, Text, View } from 'react-native';
import { MaterialIcons } from '@expo/vector-icons';
import { useKoshTheme } from '@/theme/theme';
import { typography } from '@/theme/tokens';
import { useDatabase } from '@/db/provider';
import { useCategories } from '@/hooks/useCategories';
import { addCategory, deleteCategory, renameCategory } from '@/categories/CategoryService';
import type Category from '@/db/models/Category';
import { NameEditor, Section, styles } from './common';
import { KoshButton } from '@/components/KoshButton';
import { moveId, setCategoryOrder } from '@/categories/categoryOrder';

export function CategoriesSection() {
  const c = useKoshTheme();
  const db = useDatabase();
  const { categories } = useCategories();
  const [editing, setEditing] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const confirmDelete = (k: Category) => Alert.alert(`Delete ${k.name}?`, 'Its transactions move to Needs review, and its budget is removed.', [
    { text: 'Cancel', style: 'cancel' },
    { text: 'Delete', style: 'destructive', onPress: () => deleteCategory(k.id, db).catch(e => { console.error('category delete failed', e); setErr(e instanceof Error ? e.message : 'Could not delete the category'); }) },
  ]);
  const move = (i: number, delta: -1 | 1) => setCategoryOrder(moveId(categories.map(k => k.id), i, delta)).catch(e => console.error('category reorder failed', e));
  const arrow = (i: number, delta: -1 | 1, name: string) => {
    const off = i + delta < 0 || i + delta >= categories.length;
    return (
      <Pressable accessibilityRole="button" accessibilityLabel={`Move ${name} ${delta < 0 ? 'up' : 'down'}`} disabled={off} onPress={() => move(i, delta)} hitSlop={8}>
        <MaterialIcons name={delta < 0 ? 'arrow-upward' : 'arrow-downward'} size={22} color={off ? c.outlineVariant : c.onSurfaceVariant} />
      </Pressable>
    );
  };
  return (
    <Section title="CATEGORIES">
      <Text style={[typography.bodyLg, { color: c.onSurfaceVariant }]}>Use the arrows to put the ones you pick most at the top.</Text>
      {categories.map((k, i) => editing === k.id ? (
        <NameEditor key={k.id} initial={k.name} label="Category name" action="Save" onCancel={() => setEditing(null)}
          onSubmit={async v => { await renameCategory(k.id, v, db); setEditing(null); }} />
      ) : (
        <View key={k.id} style={[styles.row, { backgroundColor: c.surfaceContainer }]}>
          {arrow(i, -1, k.name)}
          {arrow(i, 1, k.name)}
          <Text style={[typography.bodyLg, styles.rowLabel, { color: c.onSurface }]}>{k.name}{k.isSystem ? ' (built-in)' : ''}</Text>
          {!k.isSystem && <View style={styles.actions}>
            <KoshButton compact tonal label="Rename" onPress={() => setEditing(k.id)} />
            <KoshButton compact tonal label="Delete" onPress={() => confirmDelete(k)} />
          </View>}
        </View>
      ))}
      {err && <Text accessibilityRole="alert" style={[typography.bodyLg, { color: c.error }]}>{err}</Text>}
      <NameEditor label="New category" action="Add" onSubmit={async v => { await addCategory(v, db); }} />
    </Section>
  );
}
