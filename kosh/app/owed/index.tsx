import { Fragment, useState } from 'react';
import { Alert, Pressable, ScrollView, Text, View } from 'react-native';
import { MaterialIcons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import { useDatabase } from '@/db/provider';
import { useReceivables } from '@/hooks/useReceivables';
import {
  deleteReceivable, markSettled, outstanding, personKeyOf, recordRepayment, reopen, summarizeByPerson, totalOutstanding, updateAmount, writtenOff,
} from '@/receivables/ReceivableService';
import type Receivable from '@/db/models/Receivable';
import { AddOwedSheet } from '@/components/AddOwedSheet';
import { BlurSheet } from '@/components/BlurSheet';
import { KoshButton } from '@/components/KoshButton';
import { KoshCard } from '@/components/KoshCard';
import { KoshInput } from '@/components/KoshInput';
import { formatINR, toPaise } from '@/format/currency';
import { hapticLight } from '@/lib/haptics';
import { useKoshTheme } from '@/theme/theme';
import { fonts, spacing, typography } from '@/theme/tokens';

export default function OwedScreen() {
  const c = useKoshTheme();
  const router = useRouter();
  const db = useDatabase();
  const rows = useReceivables() ?? [];
  const [adding, setAdding] = useState(false);
  const [expanded, setExpanded] = useState<string | null>(null);
  const [showSettled, setShowSettled] = useState(false);
  const [sheet, setSheet] = useState<{ r: Receivable; mode: 'repay' | 'edit' } | null>(null);
  const [amount, setAmount] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const sides = [
    { iOwe: false, title: 'OWED TO YOU', none: 'Nobody owes you anything right now.' },
    { iOwe: true, title: 'YOU OWE', none: '' },
  ].map(s => {
    const own = rows.filter(r => !!r.iOwe === s.iOwe);
    const keyOf = personKeyOf(own);
    return { ...s, total: totalOutstanding(own), people: summarizeByPerson(own), entriesOf: (key: string) => own.filter(r => !r.settledAt && keyOf(r) === key) };
  });
  const settled = rows.filter(r => !!r.settledAt);

  const act = async (fn: () => Promise<void>) => {
    if (busy) return;
    setBusy(true);
    try { await fn(); hapticLight(); } catch (e) { console.error('receivable action failed', e); Alert.alert('Something went wrong', 'Please try again.'); } finally { setBusy(false); }
  };
  const confirmDelete = (r: Receivable) => Alert.alert('Delete entry?', `${r.personName} · ${formatINR(r.amount)}`, [
    { text: 'Cancel', style: 'cancel' },
    { text: 'Delete', style: 'destructive', onPress: () => act(() => deleteReceivable(r.id, db)) },
  ]);
  const confirmWriteOff = (r: Receivable) => Alert.alert('Write off?', r.iOwe ? `You won't owe ${r.personName} the remaining ${formatINR(outstanding(r))}.` : `${r.personName} won't owe the remaining ${formatINR(outstanding(r))}.`, [
    { text: 'Cancel', style: 'cancel' },
    { text: 'Write off', style: 'destructive', onPress: () => act(() => markSettled(r.id, db)) },
  ]);
  const openSheet = (r: Receivable, mode: 'repay' | 'edit') => {
    setSheet({ r, mode }); setAmount(((mode === 'repay' ? outstanding(r) : r.amount) / 100).toFixed(2)); setError('');
  };
  const submitSheet = () => {
    if (!sheet || busy) return;
    const { r, mode } = sheet;
    const paise = toPaise(amount);
    if (!Number.isSafeInteger(paise) || paise <= 0) return setError('Enter an amount greater than zero.');
    if (mode === 'repay' && paise > outstanding(r)) return setError(`That is more than the ${formatINR(outstanding(r))} outstanding.`);
    if (mode === 'edit' && paise < r.amountRepaid) return setError(`${formatINR(r.amountRepaid)} is already repaid; the amount can't be less.`);
    act(async () => { await (mode === 'repay' ? recordRepayment(r.id, paise, db) : updateAmount(r.id, paise, db)); setSheet(null); });
  };

  const money = (p: number, color: string) => <Text style={[typography.bodyLgSemibold, { color, fontFamily: fonts.monetary }]}>{formatINR(p)}</Text>;
  const link = (label: string, onPress: () => void, color = c.primary) => (
    <Pressable accessibilityRole="button" onPress={onPress} disabled={busy} style={{ paddingVertical: 8, paddingRight: 8 }}>
      <Text style={[typography.bodyLgSemibold, { color }]}>{label}</Text>
    </Pressable>
  );
  const entry = (r: Receivable, isSettled: boolean) => (
    <View key={r.id} style={{ gap: 2, paddingVertical: spacing.stackGapSm }}>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
        <Text style={[typography.bodyLg, { color: c.onSurface }]}>{r.source === 'bill_split' ? 'Bill split' : 'Manual'} · {r.createdAt.toLocaleDateString('en-IN')}</Text>
        {money(r.amount, c.onSurface)}
      </View>
      {r.amountRepaid > 0 && <Text style={[typography.labelCaps, { color: c.onSurfaceVariant }]}>{r.amountRepaid >= r.amount ? 'Paid back in full' : `Repaid ${formatINR(r.amountRepaid)}`}{isSettled ? '' : ` · outstanding ${formatINR(outstanding(r))}`}</Text>}
      {isSettled && writtenOff(r) > 0 && <Text style={[typography.labelCaps, { color: c.onSurfaceVariant }]}>Written off {formatINR(writtenOff(r))}</Text>}
      {!!r.note && <Text style={[typography.bodyLg, { color: c.onSurfaceVariant }]}>{r.note}</Text>}
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: spacing.stackGapSm }}>
        {isSettled ? link('Reopen', () => act(() => reopen(r.id, db))) : <>
          {link('Paid back', () => act(() => recordRepayment(r.id, outstanding(r), db)))}
          {link('Part payment', () => openSheet(r, 'repay'))}
          {link('Edit amount', () => openSheet(r, 'edit'))}
          {link('Write off', () => confirmWriteOff(r), c.onSurfaceVariant)}
        </>}
        {link('Delete', () => confirmDelete(r), c.error)}
      </View>
    </View>
  );

  return (
    <View style={{ flex: 1, backgroundColor: c.background }}>
      <ScrollView contentContainerStyle={{ padding: spacing.containerPadding, gap: spacing.stackGapMd, paddingBottom: 96 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.stackGapSm }}>
          <Pressable accessibilityLabel="Back" onPress={() => router.back()}><MaterialIcons name="arrow-back" size={28} color={c.onSurface} /></Pressable>
          <Text style={[typography.headlineMdMobile, { color: c.onSurface }]}>Money owed</Text>
        </View>
        {sides.filter(s => !s.iOwe || s.people.length > 0).map(s => <Fragment key={s.title}>
        <KoshCard>
          <Text style={[typography.labelCaps, { color: c.onSurfaceVariant }]}>{s.title}</Text>
          <Text style={[typography.headlineMdMobile, { color: c.onSurface, fontFamily: fonts.monetary }]}>{formatINR(s.total)}</Text>
        </KoshCard>
        {s.people.length === 0 && <Text style={[typography.bodyLg, { color: c.onSurfaceVariant }]}>{s.none}</Text>}
        {s.people.map(p => { const id = `${s.iOwe}-${p.personKey}`; return (
          <KoshCard key={id}>
            <Pressable accessibilityRole="button" accessibilityState={{ expanded: expanded === id }}
              onPress={() => setExpanded(expanded === id ? null : id)}
              style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
              <View>
                <Text style={[typography.bodyLgSemibold, { color: c.onSurface }]}>{p.name}</Text>
                <Text style={[typography.labelCaps, { color: c.onSurfaceVariant }]}>{p.openCount} open</Text>
              </View>
              {money(p.outstanding, c.onSurface)}
            </Pressable>
            {expanded === id && s.entriesOf(p.personKey).map(r => entry(r, false))}
          </KoshCard>
        ); })}
        </Fragment>)}
        {settled.length > 0 && (
          <>
            {link(`${showSettled ? 'Hide' : 'Show'} settled (${settled.length})`, () => setShowSettled(!showSettled), c.onSurfaceVariant)}
            {showSettled && <KoshCard>{settled.map(r => (
              <View key={r.id}><Text style={[typography.bodyLgSemibold, { color: c.onSurface }]}>{r.personName}{r.iOwe ? ' (you owed)' : ''}</Text>{entry(r, true)}</View>
            ))}</KoshCard>}
          </>
        )}
      </ScrollView>
      <View style={{ position: 'absolute', left: spacing.containerPadding, right: spacing.containerPadding, bottom: spacing.containerPadding }}>
        <KoshButton label="Add money owed" onPress={() => setAdding(true)} />
      </View>
      <AddOwedSheet visible={adding} onClose={() => setAdding(false)} />
      <BlurSheet visible={!!sheet} onClose={() => setSheet(null)}>
        <View style={{ padding: spacing.containerPadding, gap: spacing.stackGapMd }}>
          <Text style={[typography.headlineMdMobile, { color: c.onSurface }]}>{sheet?.mode === 'edit' ? `Edit amount · ${sheet.r.personName}` : 'Record repayment'}</Text>
          <KoshInput label="Amount (₹)" mono keyboardType="decimal-pad" value={amount} onChangeText={setAmount} />
          {!!error && <Text accessibilityRole="alert" style={[typography.bodyLg, { color: c.error }]}>{error}</Text>}
          <KoshButton label="Save" disabled={busy} onPress={submitSheet} />
        </View>
      </BlurSheet>
    </View>
  );
}
