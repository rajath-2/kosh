import { useState } from 'react';
import { Text, TextInput, View } from 'react-native';
import { useKoshTheme } from '@/theme/theme';
import { fonts, typography } from '@/theme/tokens';
import { formatINR } from '@/format/currency';
import { useOwnAccounts } from '@/hooks/useOwnAccounts';
import { useDatabase } from '@/db/provider';
import { createOwnAccount, deleteOwnAccount, setOpeningBalance } from '@/accounts/OwnAccountService';
import { recomputeAll } from '@/accounts/BalanceService';
import { BANKS } from '@/onboarding/banks';
import { NameEditor, Section, styles } from './common';
import { KoshButton } from '@/components/KoshButton';
import { KoshChip } from '@/components/KoshChip';

export function AccountsSection() {
  const c = useKoshTheme();
  const db = useDatabase();
  const accounts = useOwnAccounts();
  const [msg, setMsg] = useState<string | null>(null);
  const [editing, setEditing] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);
  const [bank, setBank] = useState(BANKS[0]);
  const [tail, setTail] = useState('');
  const [balance, setBalance] = useState('');
  const run = async (fn: () => Promise<string | null>) => {
    setMsg(null);
    try { setMsg(await fn()); } catch (e) { console.error('account action failed', e); setMsg(e instanceof Error ? e.message : 'Failed'); }
  };
  const add = () => run(async () => {
    const paise = Math.round(parseFloat(balance) * 100);
    await createOwnAccount({
      label: `${bank.label} ${tail}`, accountTail: tail, type: 'bank', openingBalance: Number.isFinite(paise) ? paise : undefined,
      linkedSourceSmsSender: bank.sender ?? undefined, linkedSourceNotificationPackage: bank.notificationPackage ?? undefined,
    }, db);
    setAdding(false); setTail(''); setBalance('');
    return null;
  });
  const remove = (id: string) => run(async () => ((await deleteOwnAccount(id, db)) ? null : 'This account has transactions or bill splits, so it cannot be deleted.'));
  const input = [styles.input, { color: c.onSurface, borderColor: c.outline }];
  return (
    <Section title="OWN ACCOUNTS">
      {accounts.length === 0 && <Text style={[typography.bodyLg, { color: c.onSurfaceVariant }]}>No accounts yet</Text>}
      {accounts.map(a => editing === a.id ? (
        <NameEditor key={a.id} initial={a.openingBalance != null ? String(a.openingBalance / 100) : ''} label="Opening balance ₹" action="Save" onCancel={() => setEditing(null)}
          onSubmit={async v => {
            const n = parseFloat(v);
            if (!Number.isFinite(n)) throw new Error('Enter a number');
            await setOpeningBalance(a.id, Math.round(n * 100), db); setEditing(null);
          }} />
      ) : (
        <View key={a.id} style={[styles.row, { backgroundColor: c.surfaceContainer }]}>
          <Text style={[typography.bodyLg, styles.rowLabel, { color: c.onSurface }]}>{a.label}{a.accountTail ? ` ····${a.accountTail}` : ''}</Text>
          <Text style={[typography.labelMonetary, { color: c.onSurface, fontFamily: fonts.monetary }]}>{formatINR(a.currentBalance ?? 0)}</Text>
          <View style={styles.actions}>
            <KoshButton compact tonal label="Opening balance" onPress={() => setEditing(a.id)} />
            <KoshButton compact tonal label="Delete" onPress={() => remove(a.id)} />
          </View>
        </View>
      ))}
      {msg && <Text accessibilityRole="alert" style={[typography.bodyLg, { color: c.error }]}>{msg}</Text>}
      {adding ? (
        <View style={{ gap: 8 }}>
          <View style={[styles.row, { backgroundColor: c.surfaceContainer, flexWrap: 'wrap', justifyContent: 'flex-start' }]}>
            {BANKS.map(b => <KoshChip key={b.label} label={b.label} selected={b === bank} onPress={() => setBank(b)} />)}
          </View>
          <TextInput accessibilityLabel="Account last 4 digits" placeholder="Last 4 digits" placeholderTextColor={c.onSurfaceVariant}
            keyboardType="number-pad" maxLength={4} value={tail} onChangeText={setTail} style={input} />
          <TextInput accessibilityLabel="Current balance in rupees" placeholder="Balance ₹ (optional)" placeholderTextColor={c.onSurfaceVariant}
            keyboardType="decimal-pad" value={balance} onChangeText={setBalance} style={input} />
          <KoshButton compact tonal label="Save account" disabled={!/^\d{4}$/.test(tail)} onPress={add} />
          <KoshButton compact tonal label="Cancel" onPress={() => setAdding(false)} />
        </View>
      ) : <KoshButton compact tonal label="Add account" onPress={() => setAdding(true)} />}
      <KoshButton compact tonal label="Recalculate balances" onPress={() => run(async () => { await recomputeAll(db); return 'Balances recalculated'; })} />
    </Section>
  );
}
