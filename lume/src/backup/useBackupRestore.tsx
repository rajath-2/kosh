import { useState } from 'react';
import { Alert, Text, View } from 'react-native';
import { BlurSheet } from '@/components/BlurSheet';
import { LumeButton } from '@/components/LumeButton';
import { LumeInput } from '@/components/LumeInput';
import { useDatabase } from '@/db/provider';
import { useLumeTheme } from '@/theme/theme';
import { spacing, typography } from '@/theme/tokens';
import { importReplace } from './BackupService';
import { pickBackupText, writePreImportSnapshot } from './backupFiles';
import { decryptBackup, isEncryptedBackup } from './backupCrypto';

const askReplace = () => new Promise<boolean>(res => Alert.alert('Replace all data?', 'Importing replaces ALL current data with the backup. This cannot be undone.', [
  { text: 'Cancel', style: 'cancel', onPress: () => res(false) },
  { text: 'Replace', style: 'destructive', onPress: () => res(true) },
], { cancelable: true, onDismiss: () => res(false) }));

/**
 * Restore a backup: pick the file, ask for its password when it's encrypted, replace the data, then `onRestored`.
 * `confirm` asks before replacing (Settings); setup skips it because a fresh install has nothing to lose.
 * Render `sheet` once; call `start` from a button.
 */
export function useBackupRestore({ confirm, onRestored }: { confirm: boolean; onRestored?: () => void | Promise<void> }) {
  const c = useLumeTheme();
  const db = useDatabase();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState<string | null>(null); // encrypted file text waiting for its password
  const [password, setPassword] = useState('');
  const [pwError, setPwError] = useState('');
  const closeSheet = () => { setPending(null); setPassword(''); setPwError(''); };

  const restore = async (json: string) => {
    if (confirm && !(await askReplace())) return;
    setBusy(true);
    try { await importReplace(db, json, writePreImportSnapshot); await onRestored?.(); }
    catch (e) { console.error('restore failed', e); setError(e instanceof Error ? e.message : 'Could not restore the backup.'); }
    finally { setBusy(false); }
  };

  const start = async () => {
    setError(null);
    let text: string | null;
    try { text = await pickBackupText(); } catch (e) { console.error('backup pick failed', e); setError('Could not open that file.'); return; }
    if (text === null) return; // picker cancelled
    if (isEncryptedBackup(text)) { setPending(text); return; }
    await restore(text); // older, unencrypted backup
  };

  const unlock = async () => {
    if (!pending) return;
    setBusy(true); setPwError('');
    let json: string;
    try { json = await decryptBackup(pending, password); }
    catch (e) { setBusy(false); setPwError(e instanceof Error ? e.message : 'Could not open the backup.'); return; }
    setBusy(false); closeSheet();
    await restore(json);
  };

  const sheet = (
    <BlurSheet visible={pending !== null} onClose={closeSheet}>
      <View style={{ padding: spacing.containerPadding, gap: spacing.stackGapMd }}>
        <Text style={[typography.headlineMdMobile, { color: c.onSurface }]}>Open backup</Text>
        <Text style={[typography.bodyLg, { color: c.onSurfaceVariant }]}>Enter the password this backup was saved with.</Text>
        <LumeInput label="Password" value={password} onChangeText={setPassword} secureTextEntry autoCapitalize="none" autoCorrect={false} autoFocus />
        {!!pwError && <Text accessibilityRole="alert" style={[typography.bodyLg, { color: c.error }]}>{pwError}</Text>}
        <LumeButton label={busy ? 'Unlocking…' : 'Unlock and restore'} disabled={busy || !password} onPress={unlock} />
      </View>
    </BlurSheet>
  );

  return { busy, error, start, sheet };
}
