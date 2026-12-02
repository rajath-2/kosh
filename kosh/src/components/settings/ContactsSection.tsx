import { useEffect, useState } from 'react';
import { Alert, Switch, Text, TextInput, View } from 'react-native';
import { useKoshTheme } from '@/theme/theme';
import { typography } from '@/theme/tokens';
import { useDatabase } from '@/db/provider';
import { useCategories } from '@/hooks/useCategories';
import { deleteContact, updateContact } from '@/contacts/ContactService';
import type Contact from '@/db/models/Contact';
import { Section, styles, switchColors } from './common';
import { KoshButton } from '@/components/KoshButton';
import { KoshChip } from '@/components/KoshChip';

function ContactEditor({ k, onDone }: { k: Contact; onDone: () => void }) {
  const c = useKoshTheme();
  const db = useDatabase();
  const { categories } = useCategories();
  const [label, setLabel] = useState(k.label);
  const [vpa, setVpa] = useState(k.vpaOrAccountRef);
  const [cat, setCat] = useState(k.defaultCategoryId);
  const [sent, setSent] = useState(k.usedForMoneySent);
  const [split, setSplit] = useState(k.usedForBillSplit);
  const [err, setErr] = useState<string | null>(null);
  // User categories plus money_sent (the contact default); other system categories are excluded. Keep the current one visible.
  const options = categories.filter(x => !x.systemKey || x.systemKey === 'money_sent' || x.id === cat);
  const input = [styles.input, { color: c.onSurface, borderColor: c.outline }];
  const save = () => updateContact(k.id, { label, vpaOrAccountRef: vpa, defaultCategoryId: cat, usedForMoneySent: sent, usedForBillSplit: split }, db)
    .then(onDone, e => setErr(e instanceof Error ? e.message : 'Could not save'));
  return (
    <View style={{ gap: 8 }}>
      <TextInput accessibilityLabel="Contact name" value={label} onChangeText={setLabel} style={input} />
      <TextInput accessibilityLabel="UPI ID or account" value={vpa} onChangeText={setVpa} autoCapitalize="none" style={input} />
      <Text style={[typography.labelCaps, { color: c.onSurfaceVariant }]}>DEFAULT CATEGORY</Text>
      <View style={[styles.row, { backgroundColor: c.surfaceContainer, flexWrap: 'wrap', justifyContent: 'flex-start' }]}>
        {options.map(o => <KoshChip key={o.id} label={o.name} selected={o.id === cat} onPress={() => setCat(o.id)} />)}
      </View>
      <View style={[styles.row, { backgroundColor: c.surfaceContainer }]}><Text style={[typography.bodyLg, { color: c.onSurface }]}>Used for money sent</Text><Switch {...switchColors(c, !!(sent))} value={sent} onValueChange={setSent} /></View>
      <View style={[styles.row, { backgroundColor: c.surfaceContainer }]}><Text style={[typography.bodyLg, { color: c.onSurface }]}>Used for bill split</Text><Switch {...switchColors(c, !!(split))} value={split} onValueChange={setSplit} /></View>
      {err && <Text accessibilityRole="alert" style={[typography.bodyLg, { color: c.error }]}>{err}</Text>}
      <KoshButton compact tonal label="Save" onPress={save} />
      <KoshButton compact tonal label="Cancel" onPress={onDone} />
    </View>
  );
}

export function ContactsSection() {
  const c = useKoshTheme();
  const db = useDatabase();
  const [contacts, setContacts] = useState<Contact[]>([]);
  const [editing, setEditing] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  useEffect(() => {
    const sub = db.get<Contact>('contacts').query().observeWithColumns(['label', 'vpa_or_account_ref', 'default_category_id', 'used_for_money_sent', 'used_for_bill_split']).subscribe(setContacts);
    return () => sub.unsubscribe();
  }, [db]);
  const confirmDelete = (k: Contact) => Alert.alert(`Delete ${k.label}?`, 'Past transactions keep their category but lose the link to this contact.', [
    { text: 'Cancel', style: 'cancel' },
    { text: 'Delete', style: 'destructive', onPress: () => deleteContact(k.id, db).catch(e => { console.error('contact delete failed', e); setErr(e instanceof Error ? e.message : 'Could not delete the contact'); }) },
  ]);
  return (
    <Section title="CONTACTS">
      {contacts.length === 0 && <Text style={[typography.bodyLg, { color: c.onSurfaceVariant }]}>No contacts yet. Label a recipient from a transaction to add one.</Text>}
      {contacts.map(k => editing === k.id ? (
        <ContactEditor key={k.id} k={k} onDone={() => setEditing(null)} />
      ) : (
        <View key={k.id} style={[styles.row, { backgroundColor: c.surfaceContainer }]}>
          <Text style={[typography.bodyLg, styles.rowLabel, { color: c.onSurface }]}>{k.label}</Text>
          <View style={styles.actions}>
            <KoshButton compact tonal label="Edit" onPress={() => setEditing(k.id)} />
            <KoshButton compact tonal label="Delete" onPress={() => confirmDelete(k)} />
          </View>
        </View>
      ))}
      {err && <Text accessibilityRole="alert" style={[typography.bodyLg, { color: c.error }]}>{err}</Text>}
    </Section>
  );
}
