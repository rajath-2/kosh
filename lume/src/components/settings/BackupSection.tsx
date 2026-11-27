import { useEffect, useState, useSyncExternalStore } from 'react';
import { Alert, Text, View } from 'react-native';
import { BlurSheet } from '@/components/BlurSheet';
import { LumeInput } from '@/components/LumeInput';
import { decryptBackup, isEncryptedBackup, passwordProblem } from '@/backup/backupCrypto';
import { useLumeTheme } from '@/theme/theme';
import { spacing, typography } from '@/theme/tokens';
import { useDatabase } from '@/db/provider';
import { getNotice, setNotice, subscribeNotice } from '@/db/resetEpoch';
import { dismissNudge, getLastExportAt, isNudgeDue } from '@/backup/BackupNudge';
import { importReplace } from '@/backup/BackupService';
import { deleteSnapshots, exportToFolder, findSnapshot, pickBackupText, writePreImportSnapshot } from '@/backup/backupFiles';
import { styles } from './common';
import { LumeButton } from '@/components/LumeButton';

export function BackupSection() {
  const c = useLumeTheme();
  const db = useDatabase();
  const [last, setLast] = useState<number | null>(null);
  const [nudge, setNudge] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [snap, setSnap] = useState<number | null>(null);
  const [empty, setEmpty] = useState(false);
  // Password sheet: 'export' asks twice; 'import' asks once for an encrypted file (its text waits in pendingImport).
  const [pw, setPw] = useState<null | 'export' | 'import'>(null);
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [pwError, setPwError] = useState('');
  const [pendingImport, setPendingImport] = useState<string | null>(null);
  const closePw = () => { setPw(null); setPassword(''); setConfirm(''); setPwError(''); setPendingImport(null); };
  const notice = useSyncExternalStore(subscribeNotice, getNotice); // 'Backup restored' must outlive the remount an import causes
  const refresh = () => {
    try { setSnap(findSnapshot()?.takenAt ?? null); } catch (e) { console.error('snapshot lookup failed', e); }
    Promise.all([db.get('transactions').query().fetchCount(), db.get('own_accounts').query().fetchCount()])
      .then(([t, a]) => setEmpty(t === 0 && a === 0)).catch(e => console.error('empty check failed', e));
    getLastExportAt().then(setLast).catch(e => console.error('backup state read failed', e));
    isNudgeDue().then(setNudge).catch(e => console.error('backup nudge read failed', e));
  };
  useEffect(refresh, []);
  useEffect(() => () => setNotice(null), []); // one-shot
  const run = async (fn: () => Promise<string | null>) => {
    setBusy(true); setMsg(null); setNotice(null);
    try { setMsg(await fn()); } catch (e) { console.error('backup failed', e); setMsg(e instanceof Error ? e.message : 'Backup failed'); }
    finally { setBusy(false); refresh(); }
  };
  const doExport = () => setPw('export');
  const confirmReplace = () => new Promise<boolean>(res => Alert.alert('Replace all data?', 'Importing replaces ALL current data with the backup. This cannot be undone.', [
    { text: 'Cancel', style: 'cancel', onPress: () => res(false) },
    { text: 'Replace', style: 'destructive', onPress: () => res(true) },
  ], { cancelable: true, onDismiss: () => res(false) }));
  const replaceWith = async (json: string) => {
    if (!(await confirmReplace())) return null;
    await importReplace(db, json, writePreImportSnapshot);
    setNotice('Backup restored'); // this component was remounted by the import; the new one shows it
    return null;
  };
  const submitPw = async () => {
    if (pw === 'export') {
      const problem = passwordProblem(password, confirm);
      if (problem) { setPwError(problem); return; }
      const p = password; closePw();
      run(async () => ((await exportToFolder(db, p)) ? 'Backup saved (password protected)' : null));
    } else if (pw === 'import' && pendingImport) {
      setBusy(true); setPwError('');
      let json: string;
      try { json = await decryptBackup(pendingImport, password); }
      catch (e) { setBusy(false); setPwError(e instanceof Error ? e.message : 'Could not open the backup.'); return; }
      setBusy(false); closePw();
      run(() => replaceWith(json));
    }
  };
  const doImport = () => run(async () => {
    const text = await pickBackupText();
    if (text === null) return null;
    if (isEncryptedBackup(text)) { setPendingImport(text); setPw('import'); return null; }
    return replaceWith(text); // older, unencrypted backup
  });
  const doRestoreSnap = () => run(async () => {
    const s = findSnapshot();
    if (!s) return 'No snapshot found';
    await importReplace(db, await s.read(), () => {}); // no new snapshot: it would replace the one being restored
    deleteSnapshots();
    setNotice('Snapshot restored');
    return null;
  });
  const days = last ? Math.floor((Date.now() - last) / 86400000) : null;
  return (
    <View style={{ gap: spacing.stackGapSm }}>
      <Text style={[typography.labelCaps, { color: c.onSurfaceVariant }]}>BACKUP & RESTORE</Text>
      {nudge && (
        <View style={styles.row}>
          <Text style={[typography.bodyLg, styles.rowLabel, { color: c.onSurface }]}>{days === null ? 'No backup yet. Export one.' : `Last backup ${days} days ago. Export one.`}</Text>
          <LumeButton compact tonal label="Dismiss" onPress={() => dismissNudge().then(refresh)} />
        </View>
      )}
      <Text style={[typography.bodyLg, { color: c.onSurfaceVariant }]}>Last export: {last ? new Date(last).toLocaleDateString() : 'never'}</Text>
      <Text style={[typography.bodyLg, { color: c.onSurfaceVariant }]}>Backups are locked with a password you choose. Without it a backup can't be opened, by anyone, including you, so keep it somewhere safe.</Text>
      {(msg ?? notice) && <Text style={[typography.bodyLg, { color: c.onSurface }]}>{msg ?? notice}</Text>}
      <LumeButton compact tonal label="Export backup" onPress={doExport} disabled={busy} />
      <LumeButton compact tonal label="Import backup" onPress={doImport} disabled={busy} />
      {snap !== null && (
        <>
          {empty && <Text style={[typography.bodyLg, { color: c.error }]}>Your data looks empty but a pre-import snapshot exists. Restore it below.</Text>}
          <LumeButton compact tonal label={`Restore pre-import snapshot (taken ${new Date(snap).toLocaleString()})`} onPress={doRestoreSnap} disabled={busy} />
        </>
      )}
      <BlurSheet visible={pw !== null} onClose={closePw}>
        <View style={{ padding: spacing.containerPadding, gap: spacing.stackGapMd }}>
          <Text style={[typography.headlineMdMobile, { color: c.onSurface }]}>{pw === 'export' ? 'Protect this backup' : 'Open backup'}</Text>
          <Text style={[typography.bodyLg, { color: c.onSurfaceVariant }]}>
            {pw === 'export' ? "Choose a password. You'll need it to restore this backup; it can't be recovered if you forget it." : 'Enter the password this backup was saved with.'}
          </Text>
          <LumeInput label="Password" value={password} onChangeText={setPassword} secureTextEntry autoCapitalize="none" autoCorrect={false} autoFocus />
          {pw === 'export' && <LumeInput label="Repeat password" value={confirm} onChangeText={setConfirm} secureTextEntry autoCapitalize="none" autoCorrect={false} />}
          {!!pwError && <Text accessibilityRole="alert" style={[typography.bodyLg, { color: c.error }]}>{pwError}</Text>}
          <LumeButton label={busy ? 'Unlocking…' : pw === 'export' ? 'Save backup' : 'Unlock and restore'} disabled={busy || !password} onPress={submitPw} />
        </View>
      </BlurSheet>
    </View>
  );
}
