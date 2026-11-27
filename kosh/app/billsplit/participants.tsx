import { useEffect, useRef, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { Q } from '@nozbe/watermelondb';
import { database } from '@/db';
import type Contact from '@/db/models/Contact';
import { ME, type SplitPerson } from '@/billsplit/BillSplitService';
import { useKoshTheme } from '@/theme/theme';
import { radius, spacing, typography } from '@/theme/tokens';
import { KoshButton } from '@/components/KoshButton';

export default function ParticipantsScreen() {
  const c = useKoshTheme();
  const { billId } = useLocalSearchParams<{ billId: string }>();
  const [people, setPeople] = useState<SplitPerson[]>([{ key: ME, name: 'Me', contactId: null }]);
  const [contacts, setContacts] = useState<Contact[]>([]);
  const [name, setName] = useState('');
  const nextId = useRef(0); // monotonic: keys never repeat after a removal

  useEffect(() => {
    const sub = database.get<Contact>('contacts').query(Q.where('used_for_bill_split', true)).observe().subscribe(setContacts);
    return () => sub.unsubscribe();
  }, []);

  const has = (key: string) => people.some(p => p.key === key);
  const toggleContact = (ct: Contact) => setPeople(ps => (has(ct.id) ? ps.filter(p => p.key !== ct.id) : [...ps, { key: ct.id, name: ct.label, contactId: ct.id }]));
  const addAdHoc = () => {
    const n = name.trim();
    if (!n) return;
    setPeople(ps => [...ps, { key: `adhoc-${nextId.current++}`, name: n, contactId: null }]); // no contact is created
    setName('');
  };
  const chip = (on: boolean) => [styles.chip, { backgroundColor: on ? c.secondaryContainer : c.surfaceContainerLow, borderColor: on ? 'transparent' : `${c.outlineVariant}80` }];
  const chipText = (on: boolean) => [typography.bodyLg, { color: on ? c.onSecondaryContainer : c.onSurface }];

  return (
    <ScrollView style={{ backgroundColor: c.background }} contentContainerStyle={styles.root} keyboardShouldPersistTaps="handled">
      <Text style={[typography.headlineMdMobile, { color: c.onSurface }]}>Who's splitting?</Text>
      <View style={styles.wrap}>
        <View style={chip(true)}><Text style={chipText(true)}>Me</Text></View>
        {contacts.map(ct => (
          <Pressable key={ct.id} accessibilityRole="checkbox" accessibilityState={{ checked: has(ct.id) }} onPress={() => toggleContact(ct)} style={chip(has(ct.id))}>
            <Text style={chipText(has(ct.id))}>{ct.label}</Text>
          </Pressable>
        ))}
        {people.filter(p => p.key.startsWith('adhoc-')).map(p => (
          <Pressable key={p.key} accessibilityRole="button" accessibilityLabel={`Remove ${p.name}`} onPress={() => setPeople(ps => ps.filter(x => x.key !== p.key))} style={chip(true)}>
            <Text style={chipText(true)}>{p.name} ✕</Text>
          </Pressable>
        ))}
      </View>
      <View style={styles.row}>
        <TextInput accessibilityLabel="Add person" placeholder="Add person" placeholderTextColor={c.onSurfaceVariant} value={name} onChangeText={setName} onSubmitEditing={addAdHoc}
          style={[styles.input, { flex: 1, backgroundColor: c.surfaceContainerLow, color: c.onSurface, borderColor: c.outline }]} />
        <Pressable accessibilityRole="button" onPress={addAdHoc}><Text style={[typography.bodyLgSemibold, { color: c.primary }]}>Add</Text></Pressable>
      </View>
      <KoshButton label="Next: assign items" onPress={() => router.push({ pathname: '/billsplit/assign', params: { billId, people: JSON.stringify(people) } })} />
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  root: { padding: spacing.containerPadding, gap: spacing.stackGapMd },
  wrap: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.stackGapSm },
  row: { flexDirection: 'row', gap: spacing.stackGapSm, alignItems: 'center' },
  chip: { borderWidth: 1, borderRadius: radius.chip, paddingVertical: spacing.stackGapSm, paddingHorizontal: spacing.stackGapMd },
  input: { borderWidth: 1, borderRadius: radius.control, padding: spacing.stackGapSm, fontSize: 16 },
  next: { alignItems: 'center', padding: spacing.stackGapMd, borderRadius: radius.control },
});
