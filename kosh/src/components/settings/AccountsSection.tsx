import { useState } from 'react';
import { Text, TextInput, View } from 'react-native';
import { useKoshTheme } from '@/theme/theme';
import { fonts, typography } from '@/theme/tokens';
import { formatINR, toPaise } from '@/format/currency';
import { useOwnAccounts } from '@/hooks/useOwnAccounts';
import { useDatabase } from '@/db/provider';
import { createOwnAccount, deleteOwnAccount, setAccountSender, setCurrentBalance } from '@/accounts/OwnAccountService';
import { recomputeAll } from '@/accounts/BalanceService';
import { BankSenderPicker } from '@/components/BankSenderPicker';
import { ImportSmsButton } from '@/components/ImportSmsButton';
import { accountLabel, BANKS } from '@/onboarding/banks';
import { NameEditor, Section, styles } from './common';
import { KoshButton } from '@/components/KoshButton';
import { KoshChip } from '@/components/KoshChip';

const DONE = 'Balances recalculated';

export function AccountsSection() {
  const c = useKoshTheme();
  const db = useDatabase();
  const accounts = useOwnAccounts();
  const [msg, setMsg] = useState<string | null>(null);
  const [editing, setEditing] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);
  const [bank, setBank] = useState(BANKS[0]);
  const [sender, setSender] = useState<string | null>(null); // picked for a bank that isn't listed
  const [linking, setLinking] = useState<string | null>(null);
  const [linked, setLinked] = useState<string | null>(null); // just linked: offer its older SMS
  const [tail, setTail] = useState('');
  const [balance, setBalance] = useState('');
  const run = async (fn: () => Promise<string | null>) => {
    setMsg(null); setLinked(null);
    try { setMsg(await fn()); } catch (e) { console.error('account action failed', e); setMsg(e instanceof Error ? e.message : 'Failed'); }
  };
  const add = () => run(async () => {
    const paise = toPaise(balance);
    await createOwnAccount({
      label: accountLabel(bank, sender, tail), accountTail: tail, type: 'bank', openingBalance: Number.isFinite(paise) ? paise : undefined,
      linkedSourceSmsSender: bank.sender ?? sender ?? undefined, linkedSourceNotificationPackage: bank.notificationPackage ?? undefined,
    }, db);
    setAdding(false); setTail(''); setBalance(''); setSender(null);
    if (!bank.sender && sender) setLinked(sender);
    return null;
  });
  const remove = (id: string) => run(async () => ((await deleteOwnAccount(id, db)) ? null : 'This account has transactions or bill splits, so it cannot be deleted.'));
  const input = [styles.input, { color: c.onSurface, borderColor: c.outline }];
  return (
    <Section title="OWN ACCOUNTS">
      {accounts.length === 0 && <Text style={[typography.bodyLg, { color: c.onSurfaceVariant }]}>No accounts yet</Text>}
      {accounts.map(a => editing === a.id ? (
        <NameEditor key={a.id} initial={a.currentBalance != null ? String(a.currentBalance / 100) : ''} label="Current balance ₹" action="Save" onCancel={() => setEditing(null)}
          onSubmit={async v => {
            const paise = toPaise(v);
            if (!Number.isFinite(paise)) throw new Error('Enter a number');
            await setCurrentBalance(a.id, paise, db); setEditing(null);
          }} />
      ) : (
        <View key={a.id} style={[styles.row, { backgroundColor: c.surfaceContainer }]}>
          <Text style={[typography.bodyLg, styles.rowLabel, { color: c.onSurface }]}>{a.label}{a.accountTail && !a.label.endsWith(a.accountTail) ? ` ····${a.accountTail}` : ''}</Text>
          <Text style={[typography.labelMonetary, { color: c.onSurface, fontFamily: fonts.monetary }]}>{formatINR(a.currentBalance ?? 0)}</Text>
          <View style={styles.actions}>
            <KoshButton compact tonal label="Update balance" onPress={() => setEditing(a.id)} />
            <KoshButton compact tonal label="Delete" onPress={() => remove(a.id)} />
          </View>
          {a.type === 'bank' && !a.linkedSourceSmsSender && (linking === a.id
            ? <BankSenderPicker value={null} onChange={s => { setLinking(null); run(async () => { await setAccountSender(a.id, s, db); setLinked(s); return null; }); }} />
            : <KoshButton compact tonal label="Read this bank's SMS" onPress={() => setLinking(a.id)} />)}
        </View>
      ))}
      {msg && <Text accessibilityRole="alert" style={[typography.bodyLg, { color: msg === DONE ? c.onSurface : c.error }]}>{msg}</Text>}
      {linked && (
        <>
          <Text accessibilityRole="alert" style={[typography.bodyLg, { color: c.onSurface }]}>Kosh now reads SMS from {linked}. Add its older payments too?</Text>
          <ImportSmsButton />
        </>
      )}
      {adding ? (
        <View style={{ gap: 8 }}>
          <View style={[styles.row, { backgroundColor: c.surfaceContainer, flexWrap: 'wrap', justifyContent: 'flex-start' }]}>
            {BANKS.map(b => <KoshChip key={b.label} label={b.label} selected={b === bank} onPress={() => setBank(b)} />)}
          </View>
          {!bank.sender && <BankSenderPicker value={sender} onChange={setSender} />}
          <TextInput accessibilityLabel="Account last 4 digits" placeholder="Last 4 digits" placeholderTextColor={c.onSurfaceVariant}
            keyboardType="number-pad" maxLength={4} value={tail} onChangeText={setTail} style={input} />
          <TextInput accessibilityLabel="Current balance in rupees" placeholder="Balance ₹ (optional)" placeholderTextColor={c.onSurfaceVariant}
            keyboardType="decimal-pad" value={balance} onChangeText={setBalance} style={input} />
          <View style={styles.actions}>
            <KoshButton compact tonal label="Cancel" onPress={() => setAdding(false)} />
            <KoshButton compact label="Save account" disabled={!/^\d{4}$/.test(tail)} onPress={add} />
          </View>
        </View>
      ) : <KoshButton compact tonal label="Add account" onPress={() => setAdding(true)} />}
      {!adding && <KoshButton compact tonal label="Recalculate balances" onPress={() => run(async () => { await recomputeAll(db); return DONE; })} />}
    </Section>
  );
}
