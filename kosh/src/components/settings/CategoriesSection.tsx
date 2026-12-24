import { useState } from 'react';
import type React from 'react';
import { Alert, Pressable, Text, View } from 'react-native';
import { MaterialIcons } from '@expo/vector-icons';
import { useKoshTheme } from '@/theme/theme';
import { spacing, typography } from '@/theme/tokens';
import { BlurSheet } from '@/components/BlurSheet';
import { CATEGORY_ICONS, categoryIcon } from '@/format/categoryIcon';
import { useDatabase } from '@/db/provider';
import { useCategories } from '@/hooks/useCategories';
import { addCategory, deleteCategory, renameCategory, setCategoryIcon } from '@/categories/CategoryService';
import type Category from '@/db/models/Category';
import { NameEditor, Section, styles } from './common';
import { KoshButton } from '@/components/KoshButton';
import { moveId, setCategoryOrder } from '@/categories/categoryOrder';

export function CategoriesSection() {
  const c = useKoshTheme();
  const db = useDatabase();
  const { categories } = useCategories();
  const [editing, setEditing] = useState<string | null>(null);
  const [iconFor, setIconFor] = useState<Category | null>(null);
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
  const action = (icon: React.ComponentProps<typeof MaterialIcons>['name'], label: string, onPress: () => void) => (
    <Pressable accessibilityRole="button" accessibilityLabel={label} onPress={onPress} hitSlop={4}
      style={{ width: 40, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center', backgroundColor: c.secondaryContainer }}>
      <MaterialIcons name={icon} size={22} color={c.onSecondaryContainer} />
    </Pressable>
  );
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
          <Text style={[typography.bodyLg, styles.rowLabel, { color: c.onSurface, minWidth: 100 }]}>{k.name}{k.isSystem ? ' (built-in)' : ''}</Text>
          {!k.isSystem && <View style={styles.actions}>
            {action(categoryIcon(k.name, k.systemKey, k.icon), `Change icon for ${k.name}`, () => setIconFor(k))}
            {action('edit', `Rename ${k.name}`, () => setEditing(k.id))}
            {action('delete-outline', `Delete ${k.name}`, () => confirmDelete(k))}
          </View>}
        </View>
      ))}
      {err && <Text accessibilityRole="alert" style={[typography.bodyLg, { color: c.error }]}>{err}</Text>}
      <NameEditor label="New category" action="Add" onSubmit={async v => { await addCategory(v, db); }} />
      <BlurSheet visible={!!iconFor} onClose={() => setIconFor(null)}>
        <View style={{ padding: spacing.containerPadding, gap: spacing.stackGapMd }}>
          <Text style={[typography.headlineMdMobile, { color: c.onSurface }]}>Choose an icon</Text>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: spacing.stackGapSm }}>
            {CATEGORY_ICONS.map(name => (
              <Pressable key={name} accessibilityRole="button" accessibilityLabel={name.replace(/-/g, ' ')}
                onPress={() => { if (iconFor) setCategoryIcon(iconFor.id, name, db).catch(e => { console.error('icon save failed', e); setErr('Could not save the icon'); }); setIconFor(null); }}
                style={{ width: 48, height: 48, borderRadius: 24, alignItems: 'center', justifyContent: 'center', backgroundColor: c.surfaceContainerHigh }}>
                <MaterialIcons name={name} size={24} color={c.onSurface} />
              </Pressable>
            ))}
          </View>
        </View>
      </BlurSheet>
    </Section>
  );
}
