import { useEffect, useRef, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { database } from '@/db';
import type Contact from '@/db/models/Contact';
import { Q } from '@nozbe/watermelondb';
import { labelRecipient } from '@/contacts/ContactService';
import { BlurSheet } from '@/components/BlurSheet';
import { LumeButton } from '@/components/LumeButton';
import { LumeInput } from '@/components/LumeInput';
import { hapticLight } from '@/lib/haptics';
import { useLumeTheme } from '@/theme/theme';
import { spacing, typography } from '@/theme/tokens';

type Props = { txnId: string | null; merchantRaw: string; onClose: () => void };

// shortcut: contacts fetched once per open, not observed; upgrade to observe if labeling happens elsewhere while open.
export function RecipientLabelSheet({ txnId, merchantRaw, onClose }: Props) {
  const c = useLumeTheme();
  const [contacts, setContacts] = useState<Contact[]>([]);
  const [name, setName] = useState('');
  const [vpa, setVpa] = useState(merchantRaw);
  const busy = useRef(false);
  useEffect(() => {
    if (!txnId) return;
    setVpa(merchantRaw); setName('');
    database.get<Contact>('contacts').query(Q.where('used_for_money_sent', true)).fetch().then(setContacts)
      .catch(e => console.error('load contacts failed', e));
  }, [txnId, merchantRaw]);

  const done = async (input: Parameters<typeof labelRecipient>[1]) => {
    if (busy.current) return;
    busy.current = true;
    try { await labelRecipient(txnId!, input); hapticLight(); onClose(); }
    catch (e) { console.error('label recipient failed', e); }
    finally { busy.current = false; }
  };
  const valid = name.trim() !== '' && vpa.trim() !== '';

  return (
    <BlurSheet visible={!!txnId} onClose={onClose}>
      <View style={styles.sheet}>
        <Text style={[typography.headlineMdMobile, { color: c.onSurface }]}>Who did you send this to?</Text>
        {contacts.map(ct => (
          <Pressable key={ct.id} accessibilityRole="button" onPress={() => done({ label: ct.label, vpaOrAccountRef: ct.vpaOrAccountRef, existingContactId: ct.id })} style={styles.row}>
            <Text style={[typography.bodyLg, { color: c.onSurface }]}>{ct.label}</Text>
          </Pressable>
        ))}
        <Text style={[typography.labelCaps, { color: c.onSurfaceVariant }]}>NEW CONTACT</Text>
        <LumeInput label="Name" value={name} onChangeText={setName} />
        <LumeInput label="UPI ID" autoCapitalize="none" value={vpa} onChangeText={setVpa} />
        <LumeButton label="Save" disabled={!valid} onPress={() => done({ label: name.trim(), vpaOrAccountRef: vpa.trim() })} />
      </View>
    </BlurSheet>
  );
}

const styles = StyleSheet.create({
  sheet: { padding: spacing.containerPadding, gap: spacing.stackGapMd },
  row: { paddingVertical: spacing.stackGapMd },
});
