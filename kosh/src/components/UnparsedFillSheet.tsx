import { useEffect, useRef, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { database } from '@/db';
import type Transaction from '@/db/models/Transaction';
import { captureService } from '@/capture/CaptureService';
import { BlurSheet } from '@/components/BlurSheet';
import { KoshButton } from '@/components/KoshButton';
import { KoshInput } from '@/components/KoshInput';
import { guessFromMessage, toPaise } from '@/format/currency';
import { useKoshTheme } from '@/theme/theme';
import { radius, spacing, typography } from '@/theme/tokens';

type Props = { txnId: string | null; onSaved: (txnId: string) => void; onClose: () => void };

export function UnparsedFillSheet({ txnId, onSaved, onClose }: Props) {
  const c = useKoshTheme();
  const [amount, setAmount] = useState('');
  const [merchant, setMerchant] = useState('');
  const [direction, setDirection] = useState<'debit' | 'credit'>('debit');
  const [message, setMessage] = useState('');
  const busy = useRef(false);
  const paise = toPaise(amount);
  const valid = paise > 0 && merchant.trim() !== '';

  // Reset on every close (not only after save) so a dismissed sheet never reopens with stale input.
  useEffect(() => {
    if (!txnId) { setAmount(''); setMerchant(''); setDirection('debit'); setMessage(''); return; }
    database.get<Transaction>('transactions').find(txnId).then(t => {
      setMessage(t.rawCaptureText);
      const guess = guessFromMessage(t.rawCaptureText);
      setAmount(a => a || guess.amount); setDirection(guess.direction);
    }).catch(e => console.error('load message failed', e));
  }, [txnId]);

  const save = async () => {
    if (busy.current) return;
    busy.current = true;
    try {
      onSaved(await captureService.updateUnparsed(txnId!, { amount: paise, merchantRaw: merchant.trim(), direction })); // merged → survivor id
    } catch (e) {
      console.error('fill unparsed failed', e);
    } finally {
      busy.current = false;
    }
  };

  return (
    <BlurSheet visible={!!txnId} onClose={onClose}>
      <View style={styles.sheet}>
        <Text style={[typography.headlineMdMobile, { color: c.onSurface }]}>Fill in details</Text>
        {!!message && (
          <View style={[styles.message, { backgroundColor: c.surfaceContainerHigh }]}>
            <Text selectable style={[typography.bodyLg, { color: c.onSurface }]}>{message}</Text>
          </View>
        )}
        <Text style={[typography.bodyLg, { color: c.onSurfaceVariant }]}>Check the amount and copy the name exactly as the message has it. Kosh then reads the next one like it by itself.</Text>
        <KoshInput label="Amount (₹)" mono keyboardType="decimal-pad" value={amount} onChangeText={setAmount} />
        <KoshInput label="Name in the message" value={merchant} onChangeText={setMerchant} />
        <View style={styles.seg}>
          {(['debit', 'credit'] as const).map(d => (
            <Pressable key={d} accessibilityRole="button" accessibilityState={{ selected: direction === d }} onPress={() => setDirection(d)}
              style={[styles.segBtn, { backgroundColor: direction === d ? c.secondaryContainer : c.surfaceContainerLow }]}>
              <Text style={[typography.bodyLg, { color: direction === d ? c.onSecondaryContainer : c.onSurface }]}>{d === 'debit' ? 'Expense' : 'Income'}</Text>
            </Pressable>
          ))}
        </View>
        <KoshButton label="Save" disabled={!valid} onPress={save} />
      </View>
    </BlurSheet>
  );
}

const styles = StyleSheet.create({
  sheet: { padding: spacing.containerPadding, gap: spacing.stackGapMd },
  message: { padding: spacing.stackGapMd, borderRadius: radius.control },
  seg: { flexDirection: 'row', gap: spacing.stackGapSm },
  segBtn: { flex: 1, alignItems: 'center', padding: spacing.stackGapMd, borderRadius: radius.control },
});
