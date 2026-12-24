import { useEffect, useState, useSyncExternalStore } from 'react';
import { Alert, Text, View } from 'react-native';
import { BlurSheet } from '@/components/BlurSheet';
import { KoshInput } from '@/components/KoshInput';
import { passwordProblem } from '@/backup/backupCrypto';
import { useBackupRestore } from '@/backup/useBackupRestore';
import { useKoshTheme } from '@/theme/theme';
import { spacing, typography } from '@/theme/tokens';
import { useDatabase } from '@/db/provider';
import { getNotice, setNotice, subscribeNotice } from '@/db/resetEpoch';
import { dismissNudge, getLastExportAt, isNudgeDue } from '@/backup/BackupNudge';
import { importReplace } from '@/backup/BackupService';
import { deleteSnapshots, exportCsv, exportToFolder, findSnapshot } from '@/backup/backupFiles';
import { styles } from './common';
import { KoshButton } from '@/components/KoshButton';

export function BackupSection() {
  const c = useKoshTheme();
  const db = useDatabase();
  const [last, setLast] = useState<number | null>(null);
  const [nudge, setNudge] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [snap, setSnap] = useState<number | null>(null);
  const [empty, setEmpty] = useState(false);
  // Export password sheet (asks twice). Import, with its own password sheet, is the shared restore flow.
  const [pw, setPw] = useState<null | 'export'>(null);
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [pwError, setPwError] = useState('');
  const closePw = () => { setPw(null); setPassword(''); setConfirm(''); setPwError(''); };
  const restore = useBackupRestore({ confirm: true, onRestored: () => setNotice('Backup restored') }); // shown by the remounted section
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
  const submitPw = async () => {
    if (pw === 'export') {
      const problem = passwordProblem(password, confirm);
      if (problem) { setPwError(problem); return; }
      const p = password; closePw();
      run(async () => ((await exportToFolder(db, p)) ? 'Backup saved (password protected)' : null));
    }
  };
  const doImport = () => { setMsg(null); setNotice(null); restore.start(); };
  const doRestoreSnap = () => run(async () => {
    const s = findSnapshot();
    if (!s) return 'No snapshot found';
    await importReplace(db, await s.read(), () => {}); // no new snapshot: it would replace the one being restored
    deleteSnapshots();
    setNotice('Snapshot restored');
    return null;
  });
  const confirmRestoreSnap = () => Alert.alert('Restore this snapshot?', 'Everything now in Kosh is replaced with the data from before your last import.', [
    { text: 'Cancel', style: 'cancel' },
    { text: 'Restore', style: 'destructive', onPress: () => { doRestoreSnap(); } },
  ]);
  const doCsv = () => Alert.alert('Export as a spreadsheet?', "The CSV file isn't password protected: any app or person with the file can read your transactions.", [
    { text: 'Cancel', style: 'cancel' },
    { text: 'Export', onPress: () => { run(async () => ((await exportCsv(db)) ? 'Spreadsheet saved' : null)); } },
  ]);
  const days = last ? Math.floor((Date.now() - last) / 86400000) : null;
  return (
    <View style={{ gap: spacing.stackGapSm }}>
      <Text style={[typography.labelCaps, { color: c.onSurfaceVariant }]}>BACKUP & RESTORE</Text>
      {nudge && (
        <View style={[styles.row, { backgroundColor: c.surfaceContainer }]}>
          <Text style={[typography.bodyLg, styles.rowLabel, { color: c.onSurface }]}>{days === null ? 'No backup yet. Export one.' : `Last backup ${days} days ago. Export one.`}</Text>
          <KoshButton compact tonal label="Dismiss" onPress={() => dismissNudge().then(refresh)} />
        </View>
      )}
      {!nudge && <Text style={[typography.bodyLg, { color: c.onSurfaceVariant }]}>Last export: {last ? new Date(last).toLocaleDateString() : 'never'}</Text>}
      <Text style={[typography.bodyLg, { color: c.onSurfaceVariant }]}>Backups are locked with a password you choose. Without it a backup can't be opened, by anyone, including you, so keep it somewhere safe.</Text>
      {(msg ?? notice) && <Text style={[typography.bodyLg, { color: c.onSurface }]}>{msg ?? notice}</Text>}
      {restore.error && <Text accessibilityRole="alert" style={[typography.bodyLg, { color: c.error }]}>{restore.error}</Text>}
      <KoshButton compact tonal label="Export backup" onPress={doExport} disabled={busy} />
      <KoshButton compact tonal label="Import backup" onPress={doImport} disabled={busy || restore.busy} />
      <KoshButton compact tonal label="Export as CSV" onPress={doCsv} disabled={busy} />
      {snap !== null && (
        <>
          {empty && <Text style={[typography.bodyLg, { color: c.error }]}>Your data looks empty but a pre-import snapshot exists. Restore it below.</Text>}
          <KoshButton compact tonal label={`Restore pre-import snapshot (taken ${new Date(snap).toLocaleString()})`} onPress={confirmRestoreSnap} disabled={busy} />
        </>
      )}
      <BlurSheet visible={pw !== null} onClose={closePw}>
        <View style={{ padding: spacing.containerPadding, gap: spacing.stackGapMd }}>
          <Text style={[typography.headlineMdMobile, { color: c.onSurface }]}>Protect this backup</Text>
          <Text style={[typography.bodyLg, { color: c.onSurfaceVariant }]}>
            Choose a password. You'll need it to restore this backup; it can't be recovered if you forget it.
          </Text>
          <KoshInput label="Password" value={password} onChangeText={setPassword} secureTextEntry autoCapitalize="none" autoCorrect={false} autoFocus />
          <KoshInput label="Repeat password" value={confirm} onChangeText={setConfirm} secureTextEntry autoCapitalize="none" autoCorrect={false} />
          {!!pwError && <Text accessibilityRole="alert" style={[typography.bodyLg, { color: c.error }]}>{pwError}</Text>}
          <KoshButton label="Save backup" disabled={busy || !password} onPress={submitPw} />
        </View>
      </BlurSheet>
      {restore.sheet}
    </View>
  );
}
