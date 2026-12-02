import { useEffect, useRef, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { BlurSheet } from '@/components/BlurSheet';
import { KoshButton } from '@/components/KoshButton';
import { KoshChip } from '@/components/KoshChip';
import { KoshInput } from '@/components/KoshInput';
import { useCategories } from '@/hooks/useCategories';
import { useOwnAccounts } from '@/hooks/useOwnAccounts';
import { createManualEntry, type UiDirection } from '@/manual/ManualEntryService';
import { systemCategoryId } from '@/transfers/TransferService';
import { useKoshTheme } from '@/theme/theme';
import { radius, spacing, typography } from '@/theme/tokens';

const DIRECTIONS: { key: UiDirection; label: string }[] = [
  { key: 'expense', label: 'Expense' }, { key: 'income', label: 'Income' }, { key: 'transfer', label: 'Transfer' },
];
const DAY_MS = 24 * 60 * 60 * 1000;

// shortcut: date is Today/Yesterday chips (time = now), no native date picker dep; upgrade with @react-native-community/datetimepicker.
export function ManualEntryModal({ visible, onClose }: { visible: boolean; onClose: () => void }) {
  const c = useKoshTheme();
  const { pickable } = useCategories();
  const accounts = useOwnAccounts();
  const [dir, setDir] = useState<UiDirection>('expense');
  const [amount, setAmount] = useState('');
  const [merchant, setMerchant] = useState('');
  const [categoryId, setCategoryId] = useState<string | null>(null);
  const [accountId, setAccountId] = useState<string | null>(null);
  // One account: pre-select it so spends move the balance; tapping it off (cash) sticks until the sheet closes.
  const accountTouched = useRef(false);
  useEffect(() => {
    if (visible && !accountTouched.current && accounts.length === 1) setAccountId(accounts[0].id);
  }, [visible, accounts]);
  const pickAccount = (k: string | null) => { accountTouched.current = true; setAccountId(cur => (cur === k ? null : k)); };
  const [toId, setToId] = useState<string | null>(null);
  const [daysAgo, setDaysAgo] = useState(0);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  const paise = Math.round(parseFloat(amount) * 100);
  const isTransfer = dir === 'transfer';
  const isIncome = dir === 'income'; // income is always Money Received, like a captured credit
  const valid = paise > 0 && (isTransfer || isIncome || !!categoryId) && (!isTransfer || !toId || (!!accountId && toId !== accountId));

  // Merchant is optional: a quick or cash entry is titled by what it was.
  const title = () => merchant.trim() || (isTransfer ? 'Transfer' : dir === 'income' ? 'Income' : pickable.find(p => p.id === categoryId)?.name ?? 'Expense');
  const close = () => { accountTouched.current = false; setAmount(''); setMerchant(''); setCategoryId(null); setAccountId(null); setToId(null); setDaysAgo(0); setDir('expense'); onClose(); };
  const save = async () => {
    if (saving) return; // guards double-tap before the disabled state renders
    setSaving(true); setError('');
    try {
      await createManualEntry({
        uiDirection: dir, amountPaise: paise, merchant: title(),
        categoryId: isTransfer ? await systemCategoryId('internal_transfer') : isIncome ? await systemCategoryId('money_received') : categoryId!,
        accountId, counterpartyAccountId: isTransfer ? toId : null, date: new Date(Date.now() - daysAgo * DAY_MS),
      });
      close();
    } catch (e) {
      console.error('manual entry save failed', e);
      setError('Could not save the transaction. Please try again.');
    } finally {
      setSaving(false);
    }
  };

  const chips = <T extends string | number | null>(items: { key: T; label: string }[], sel: T, set: (k: T) => void) => (
    <View style={styles.row}>
      {items.map(i => <KoshChip key={String(i.key)} label={i.label} selected={sel === i.key} onPress={() => set(i.key)} accessibilityRole="radio" />)}
    </View>
  );
  const acctItems = accounts.map(a => ({ key: a.id as string | null, label: a.label }));
  const label = (t: string) => <Text style={[typography.labelCaps, { color: c.onSurfaceVariant }]}>{t}</Text>;

  return (
    <BlurSheet visible={visible} onClose={close}>
        <View style={styles.content}>
          <Text style={[typography.headlineMdMobile, { color: c.onSurface }]}>Add transaction</Text>
          <KoshInput label="Amount (₹)" mono keyboardType="decimal-pad" value={amount} onChangeText={setAmount} />
          {chips(DIRECTIONS, dir, setDir)}
          <KoshInput label="Paid to / where (optional)" value={merchant} onChangeText={setMerchant} />
          {!isTransfer && !isIncome && label('CATEGORY')}
          {!isTransfer && !isIncome && chips(pickable.map(p => ({ key: p.id as string | null, label: p.name })), categoryId, setCategoryId)}
          {label(isTransfer ? 'FROM ACCOUNT' : 'ACCOUNT')}
          {chips(acctItems, accountId, pickAccount)}
          {isTransfer && label('TO ACCOUNT')}
          {isTransfer && chips(acctItems, toId, setToId)}
          {label('DATE')}
          {chips([{ key: 0, label: 'Today' }, { key: 1, label: 'Yesterday' }], daysAgo, setDaysAgo)}
          {!!error && <Text style={[typography.bodyLg, { color: c.error }]}>{error}</Text>}
          <KoshButton label="Save" disabled={!valid || saving} onPress={save} />
        </View>
    </BlurSheet>
  );
}

const styles = StyleSheet.create({
  content: { padding: spacing.containerPadding, gap: spacing.stackGapMd },
  row: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.stackGapSm },
});
