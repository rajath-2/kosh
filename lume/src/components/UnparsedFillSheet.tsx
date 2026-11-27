import { useEffect, useRef, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { captureService } from '@/capture/CaptureService';
import { BlurSheet } from '@/components/BlurSheet';
import { LumeButton } from '@/components/LumeButton';
import { LumeInput } from '@/components/LumeInput';
import { useLumeTheme } from '@/theme/theme';
import { radius, spacing, typography } from '@/theme/tokens';

type Props = { txnId: string | null; onSaved: (txnId: string) => void; onClose: () => void };

export function UnparsedFillSheet({ txnId, onSaved, onClose }: Props) {
  const c = useLumeTheme();
  const [amount, setAmount] = useState('');
  const [merchant, setMerchant] = useState('');
  const [direction, setDirection] = useState<'debit' | 'credit'>('debit');
  const busy = useRef(false);
  const paise = Math.round(parseFloat(amount) * 100);
  const valid = paise > 0 && merchant.trim() !== '';

  // Reset on every close (not only after save) so a dismissed sheet never reopens with stale input.
  useEffect(() => { if (!txnId) { setAmount(''); setMerchant(''); setDirection('debit'); } }, [txnId]);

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
        <LumeInput label="Amount (₹)" mono keyboardType="decimal-pad" value={amount} onChangeText={setAmount} />
        <LumeInput label="Merchant" value={merchant} onChangeText={setMerchant} />
        <View style={styles.seg}>
          {(['debit', 'credit'] as const).map(d => (
            <Pressable key={d} accessibilityRole="button" accessibilityState={{ selected: direction === d }} onPress={() => setDirection(d)}
              style={[styles.segBtn, { backgroundColor: direction === d ? c.secondaryContainer : c.surfaceContainerLow }]}>
              <Text style={[typography.bodyLg, { color: direction === d ? c.onSecondaryContainer : c.onSurface }]}>{d === 'debit' ? 'Expense' : 'Income'}</Text>
            </Pressable>
          ))}
        </View>
        <LumeButton label="Save" disabled={!valid} onPress={save} />
      </View>
    </BlurSheet>
  );
}

const styles = StyleSheet.create({
  sheet: { padding: spacing.containerPadding, gap: spacing.stackGapMd },
  seg: { flexDirection: 'row', gap: spacing.stackGapSm },
  segBtn: { flex: 1, alignItems: 'center', padding: spacing.stackGapMd, borderRadius: radius.control },
});
