import { useState } from 'react';
import { Alert, Text, View } from 'react-native';
import { useKoshTheme } from '@/theme/theme';
import { typography } from '@/theme/tokens';
import { useDatabase } from '@/db/provider';
import { useCategories } from '@/hooks/useCategories';
import { addCategory, deleteCategory, renameCategory } from '@/categories/CategoryService';
import type Category from '@/db/models/Category';
import { NameEditor, Section, styles } from './common';
import { KoshButton } from '@/components/KoshButton';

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
  return (
    <Section title="CATEGORIES">
      {categories.map(k => editing === k.id ? (
        <NameEditor key={k.id} initial={k.name} label="Category name" action="Save" onCancel={() => setEditing(null)}
          onSubmit={async v => { await renameCategory(k.id, v, db); setEditing(null); }} />
      ) : (
        <View key={k.id} style={styles.row}>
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
