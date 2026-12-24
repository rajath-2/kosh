import { useState } from 'react';
import { Text, View } from 'react-native';
import { enableSmsCapture } from '@/capture/enableSmsCapture';
import { findBankSenders } from '@/capture/smsInbox';
import { KoshButton } from '@/components/KoshButton';
import { KoshChip } from '@/components/KoshChip';
import { useKoshTheme } from '@/theme/theme';
import { spacing, typography } from '@/theme/tokens';

/** For a bank that isn't listed: the user picks which SMS sender is their bank, and Kosh reads only that one. */
export function BankSenderPicker({ value, onChange }: { value: string | null; onChange: (sender: string) => void }) {
  const c = useKoshTheme();
  const [senders, setSenders] = useState<string[] | null>(null);
  const [error, setError] = useState('');
  const find = async () => {
    setError('');
    try {
      if (!(await enableSmsCapture())) { setError('Allow SMS access to find your bank.'); return; }
      setSenders(await findBankSenders());
    } catch (e) { console.error('bank sender lookup failed', e); setError('Could not look up your SMS senders. Please try again.'); }
  };
  const text = [typography.bodyLg, { color: c.onSurfaceVariant }];
  return (
    <View style={{ gap: spacing.stackGapSm }}>
      {!senders?.length && <Text style={text}>{senders ? "No bank messages found on this phone yet. You can pick the sender in Settings once your bank texts you." : 'Kosh needs to know which SMS sender is your bank. It reads only the one you pick.'}</Text>}
      {!senders?.length && <KoshButton compact tonal label="Find my bank's SMS" onPress={find} />}
      {!!senders?.length && (
        <>
          <Text style={text}>Which of these is your bank?</Text>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: spacing.stackGapSm }}>
            {senders.map(s => <KoshChip key={s} label={s} selected={value === s} onPress={() => onChange(s)} accessibilityRole="radio" />)}
          </View>
        </>
      )}
      {!!error && <Text accessibilityRole="alert" style={[typography.bodyLg, { color: c.error }]}>{error}</Text>}
    </View>
  );
}
