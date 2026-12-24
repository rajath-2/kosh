import { useEffect, useRef, useState } from 'react';
import { Alert, StyleSheet, Text, View } from 'react-native';
import type Transaction from '@/db/models/Transaction';
import { useDatabase } from '@/db/provider';
import { useOwnAccounts } from '@/hooks/useOwnAccounts';
import { editTransaction } from '@/transactions/TransactionService';
import { BlurSheet } from '@/components/BlurSheet';
import { DateChips } from '@/components/DateChips';
import { KoshButton } from '@/components/KoshButton';
import { KoshChip } from '@/components/KoshChip';
import { KoshInput } from '@/components/KoshInput';
import { toPaise } from '@/format/currency';
import { hapticLight } from '@/lib/haptics';
import { useKoshTheme } from '@/theme/theme';
import { spacing, typography } from '@/theme/tokens';

export function EditTransactionSheet({ txn, onClose }: { txn: Transaction | null; onClose: () => void }) {
  const c = useKoshTheme();
  const db = useDatabase();
  const accounts = useOwnAccounts();
  const [amount, setAmount] = useState('');
  const [payee, setPayee] = useState('');
  const [date, setDate] = useState(() => new Date());
  const [accountId, setAccountId] = useState<string | null>(null);
  const [error, setError] = useState('');
  const busy = useRef(false);
  useEffect(() => {
    if (!txn) return;
    setAmount((txn.amount / 100).toFixed(2).replace(/\.00$/, '')); setPayee(txn.merchantRaw); setDate(txn.occurredAt); setAccountId(txn.accountRef); setError('');
  }, [txn]);
  const save = async () => {
    if (busy.current || !txn) return;
    busy.current = true; setError('');
    let closed = false;
    try {
      await editTransaction(txn.id, { amount: toPaise(amount), merchantRaw: payee, occurredAt: date, accountRef: accountId }, db, () => { closed = true; hapticLight(); onClose(); });
    } catch (e) {
      const why = e instanceof Error ? e.message : 'Could not save. Please try again.';
      if (closed) Alert.alert('Edit not saved', why); else setError(why);
    }
    finally { busy.current = false; }
  };
  const label = (t: string) => <Text style={[typography.labelCaps, { color: c.onSurfaceVariant }]}>{t}</Text>;
  return (
    <BlurSheet visible={!!txn} onClose={onClose}>
      <View style={styles.sheet}>
        <Text style={[typography.headlineMdMobile, { color: c.onSurface }]}>Edit transaction</Text>
        <KoshInput label="Amount (₹)" mono keyboardType="decimal-pad" value={amount} onChangeText={setAmount} />
        <KoshInput label={txn?.direction === 'credit' ? 'From' : 'Paid to'} value={payee} onChangeText={setPayee} />
        {label('DATE')}
        <DateChips value={date} onChange={setDate} />
        {accounts.length > 0 && label('ACCOUNT')}
        {accounts.length > 0 && (
          <View style={styles.row}>
            {accounts.map(a => <KoshChip key={a.id} label={a.label} selected={accountId === a.id} onPress={() => setAccountId(a.id)} accessibilityRole="radio" />)}
            <KoshChip label="None" selected={!accountId} onPress={() => setAccountId(null)} accessibilityRole="radio" />
          </View>
        )}
        {!!error && <Text accessibilityRole="alert" style={[typography.bodyLg, { color: c.error }]}>{error}</Text>}
        <KoshButton label="Save" onPress={save} />
      </View>
    </BlurSheet>
  );
}

const styles = StyleSheet.create({
  sheet: { padding: spacing.containerPadding, gap: spacing.stackGapMd },
  row: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.stackGapSm },
});
