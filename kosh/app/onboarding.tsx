import { useEffect, useState } from 'react';
import { AppState, KeyboardAvoidingView, Linking, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { useRouter } from 'expo-router';
import { useKoshTheme } from '@/theme/theme';
import { radius, spacing, typography } from '@/theme/tokens';
import { openNotificationSettings } from '@/capture/NotificationListener';
import { readPermissions } from '@/onboarding/permissions';
import { KoshButton } from '@/components/KoshButton';
import { KoshChip } from '@/components/KoshChip';
import { useBackupRestore } from '@/backup/useBackupRestore';
import { enableSmsCapture } from '@/capture/enableSmsCapture';
import { requestNotificationPermission } from '@/notifications/requestNotificationPermission';
import { createOwnAccount } from '@/accounts/OwnAccountService';
import { markOnboardingDone } from '@/onboarding/onboardingState';
import { BankSenderPicker } from '@/components/BankSenderPicker';
import { accountLabel, BANKS } from '@/onboarding/banks';
import { toPaise } from '@/format/currency';

export default function OnboardingScreen() {
  const c = useKoshTheme();
  const router = useRouter();
  const [bank, setBank] = useState(BANKS[0]);
  const [sender, setSender] = useState<string | null>(null); // picked for a bank that isn't listed
  const [tail, setTail] = useState('');
  const [vpa, setVpa] = useState('');
  const [balance, setBalance] = useState('');
  const [notifOk, setNotifOk] = useState<boolean | null>(null);
  const [smsOk, setSmsOk] = useState<boolean | null>(null);
  const [postOk, setPostOk] = useState<boolean | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  // Coming from a backup: it already holds the accounts, so a successful restore finishes setup.
  const restore = useBackupRestore({ confirm: false, onRestored: async () => { await markOnboardingDone(); router.replace('/(tabs)'); } });

  // Show what's already granted, and re-check when the user comes back from a system settings screen.
  useEffect(() => {
    const read = () => readPermissions().then(p => { setNotifOk(p.notificationAccess); setSmsOk(p.sms); setPostOk(p.postNotifications); });
    read();
    const sub = AppState.addEventListener('change', st => { if (st === 'active') read(); });
    return () => sub.remove();
  }, []);
  const grantNotif = () => openNotificationSettings();
  const grantPost = () => { requestNotificationPermission().then(setPostOk).catch(e => console.error('post-notifications request failed', e)); };
  const grantSms = async () => setSmsOk(await enableSmsCapture());
  const battery = () => Linking.sendIntent('android.settings.IGNORE_BATTERY_OPTIMIZATION_SETTINGS').catch(() => {});

  const paise = toPaise(balance);
  const valid = /^\d{4}$/.test(tail);
  const finish = async () => {
    setSaving(true); setError('');
    try {
      await createOwnAccount({ // idempotent on label+tail, so retry after a failed flag write is safe
        label: accountLabel(bank, sender, tail), accountTail: tail, upiVpa: vpa.trim() || undefined, type: 'bank',
        openingBalance: Number.isFinite(paise) ? paise : undefined, // paise
        linkedSourceSmsSender: bank.sender ?? sender ?? undefined,
        linkedSourceNotificationPackage: bank.notificationPackage ?? undefined,
      });
      await markOnboardingDone();
      router.replace('/(tabs)');
    } catch (e) {
      console.error('onboarding finish failed', e);
      setError('Could not save your account. Please try again.');
    } finally {
      setSaving(false);
    }
  };

  const input = [styles.input, { backgroundColor: c.surfaceContainerLow, color: c.onSurface, borderColor: `${c.outline}99` }];
  const perm = (label: string, granted: boolean | null, onPress: () => void) =>
    <KoshButton label={granted ? `${label}  ✓` : label} tonal={!!granted} onPress={onPress} />;
  return (
    <KeyboardAvoidingView behavior="padding" style={{ flex: 1, backgroundColor: c.background }}>
      <ScrollView contentContainerStyle={styles.container} keyboardShouldPersistTaps="handled">
        <Text style={[typography.headlineMdMobile, { color: c.onBackground }]}>Set up Kosh</Text>

        <Text style={[typography.labelCaps, { color: c.onSurfaceVariant }]}>PERMISSIONS</Text>
        {perm('Notification access', notifOk, grantNotif)}
        {perm('Show categorize prompts', postOk, grantPost)}
        {perm('SMS access', smsOk, grantSms)}
        <KoshButton label="Allow background activity" tonal onPress={battery} />

        <Text style={[typography.labelCaps, { color: c.onSurfaceVariant }]}>PRIMARY BANK ACCOUNT</Text>
        <View style={styles.chips}>
          {BANKS.map(b => <KoshChip key={b.label} label={b.label} selected={bank === b} onPress={() => setBank(b)} accessibilityRole="radio" />)}
        </View>
        {!bank.sender && <BankSenderPicker value={sender} onChange={setSender} />}
        <TextInput accessibilityLabel="Account last 4 digits" placeholder="Account last 4 digits" placeholderTextColor={c.onSurfaceVariant}
          keyboardType="number-pad" maxLength={4} value={tail} onChangeText={setTail} style={input} />
        <TextInput accessibilityLabel="UPI ID" placeholder="UPI ID (optional)" placeholderTextColor={c.onSurfaceVariant}
          autoCapitalize="none" value={vpa} onChangeText={setVpa} style={input} />
        <TextInput accessibilityLabel="Current balance in rupees" placeholder="Current balance ₹ (optional)" placeholderTextColor={c.onSurfaceVariant}
          keyboardType="decimal-pad" value={balance} onChangeText={setBalance} style={input} />

        <KoshButton label="Continue" disabled={!valid || saving} onPress={finish} />
        {!!error && <Text accessibilityRole="alert" style={[typography.bodyLg, { color: c.error }]}>{error}</Text>}

        <Text style={[typography.labelCaps, { color: c.onSurfaceVariant, marginTop: spacing.stackGapMd }]}>USED KOSH BEFORE?</Text>
        <KoshButton label={restore.busy ? 'Restoring…' : 'Restore from a backup'} tonal disabled={restore.busy || saving} onPress={restore.start} />
        {!!restore.error && <Text accessibilityRole="alert" style={[typography.bodyLg, { color: c.error }]}>{restore.error}</Text>}
      </ScrollView>
      {restore.sheet}
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  container: { padding: spacing.containerPadding, gap: spacing.stackGapMd },
  input: { borderWidth: 1, borderRadius: radius.control, paddingHorizontal: 16, paddingVertical: 14 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.stackGapSm },
});
