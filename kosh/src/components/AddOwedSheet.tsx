import { useEffect, useRef, useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { useDatabase } from '@/db/provider';
import type Contact from '@/db/models/Contact';
import { addReceivable } from '@/receivables/ReceivableService';
import { toPaise } from '@/format/currency';
import { BlurSheet } from '@/components/BlurSheet';
import { KoshButton } from '@/components/KoshButton';
import { KoshChip } from '@/components/KoshChip';
import { KoshInput } from '@/components/KoshInput';
import { hapticLight } from '@/lib/haptics';
import { useKoshTheme } from '@/theme/theme';
import { radius, spacing, typography } from '@/theme/tokens';

// Contacts are a pick-list convenience; typing a free name works too (shortcut: fetched on open, not observed).
export function AddOwedSheet({ visible, onClose }: { visible: boolean; onClose: () => void }) {
  const c = useKoshTheme();
  const db = useDatabase();
  const [contacts, setContacts] = useState<Contact[]>([]);
  const [name, setName] = useState('');
  const [contactId, setContactId] = useState<string | null>(null);
  const [amount, setAmount] = useState('');
  const [note, setNote] = useState('');
  const [iOwe, setIOwe] = useState(false);
  const [error, setError] = useState('');
  const busy = useRef(false);

  useEffect(() => {
    if (!visible) return;
    db.get<Contact>('contacts').query().fetch().then(setContacts).catch(e => console.error('load contacts failed', e));
  }, [visible, db]);

  const close = () => { setName(''); setContactId(null); setAmount(''); setNote(''); setIOwe(false); setError(''); onClose(); };
  const save = async () => {
    if (busy.current) return;
    const paise = toPaise(amount);
    if (!name.trim()) return setError('Enter a name.');
    if (!Number.isSafeInteger(paise) || paise <= 0) return setError('Enter an amount greater than zero.');
    busy.current = true; setError('');
    try {
      await addReceivable({ personName: name, contactId, amount: paise, note, iOwe }, db);
      hapticLight(); close();
    } catch (e) {
      console.error('add receivable failed', e);
      setError('Could not save. Please try again.');
    } finally { busy.current = false; }
  };

  return (
    <BlurSheet visible={visible} onClose={close}>
      <View style={{ padding: spacing.containerPadding, gap: spacing.stackGapMd }}>
        <Text style={[typography.headlineMdMobile, { color: c.onSurface }]}>Add money owed</Text>
        <View style={{ flexDirection: 'row', gap: spacing.stackGapSm }}>
          <KoshChip label="They owe me" selected={!iOwe} onPress={() => setIOwe(false)} accessibilityRole="radio" />
          <KoshChip label="I owe them" selected={iOwe} onPress={() => setIOwe(true)} accessibilityRole="radio" />
        </View>
        {contacts.length > 0 && (
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: spacing.stackGapSm }}>
            {contacts.map(k => (
              <Pressable key={k.id} accessibilityRole="button" accessibilityState={{ selected: contactId === k.id }}
                onPress={() => { setContactId(k.id); setName(k.label); }}
                style={{ paddingHorizontal: 12, paddingVertical: 8, borderRadius: radius.control, backgroundColor: contactId === k.id ? c.secondaryContainer : c.surfaceContainerLow }}>
                <Text style={[typography.bodyLg, { color: c.onSurface }]}>{k.label}</Text>
              </Pressable>
            ))}
          </View>
        )}
        <KoshInput label={iOwe ? 'Who you owe' : 'Who owes you'} value={name} onChangeText={t => { setName(t); setContactId(null); }} />
        <KoshInput label="Amount (₹)" mono keyboardType="decimal-pad" value={amount} onChangeText={setAmount} />
        <KoshInput label="Note (optional)" value={note} onChangeText={setNote} />
        {!!error && <Text accessibilityRole="alert" style={[typography.bodyLg, { color: c.error }]}>{error}</Text>}
        <KoshButton label="Save" onPress={save} />
      </View>
    </BlurSheet>
  );
}
