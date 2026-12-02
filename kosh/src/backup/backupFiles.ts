// Native file access (SAF pickers) kept apart so BackupService stays importable under jest.
import { Directory, File, Paths } from 'expo-file-system';
import { dumpAll, serializeBackup } from './BackupService';
import { getCategoryOrder } from '@/categories/categoryOrder';
import type { Database } from '@nozbe/watermelondb';
import { markExported } from './BackupNudge';
import { encryptBackup } from './backupCrypto';

const SNAP_RE = /^kosh-pre-import-(\d+)\.json$/;

/** Returns false if the user cancelled the folder picker; other errors propagate. */
export async function exportToFolder(db: Database, password: string): Promise<boolean> {
  const json = await encryptBackup(serializeBackup(await dumpAll(db), await getCategoryOrder()), password);
  let dir: Directory;
  try { dir = await Directory.pickDirectoryAsync(); } catch (e) {
    if (/cancel/i.test(`${(e as any)?.code ?? ''} ${(e as any)?.message ?? ''}`)) return false;
    console.error('folder pick failed', e);
    throw e;
  }
  dir.createFile(`kosh-backup-${new Date().toISOString().slice(0, 10)}.json`, 'application/json').write(json);
  await markExported();
  deleteSnapshots(); // a good export exists; don't leave the private pre-import copy lingering
  return true;
}

/** Returns the chosen file's text, or null if cancelled. */
export async function pickBackupText(): Promise<string | null> {
  const r = await File.pickFileAsync({ mimeTypes: ['application/json', 'text/plain', '*/*'] });
  return r.canceled ? null : r.result.text();
}

const snapshots = () => Paths.document.list().filter((f): f is File => f instanceof File && SNAP_RE.test(f.name));

export function deleteSnapshots(): void {
  for (const f of snapshots()) f.delete();
}

/** Pre-import safety copy in app-private storage (not evictable cache). Only the latest is kept. */
export function writePreImportSnapshot(json: string): void {
  const old = snapshots();
  const f = new File(Paths.document, `kosh-pre-import-${Date.now()}.json`);
  f.create({ overwrite: true });
  f.write(json);
  old.forEach(o => o.delete());
}

export function findSnapshot(): { takenAt: number; read: () => Promise<string> } | null {
  const latest = snapshots().map(f => ({ f, t: Number(SNAP_RE.exec(f.name)![1]) })).sort((a, b) => b.t - a.t)[0];
  return latest ? { takenAt: latest.t, read: () => latest.f.text() } : null;
}
