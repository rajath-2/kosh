import type { Database } from '@nozbe/watermelondb';
import { schema } from '@/db/schema';
import { recomputeAll } from '@/accounts/BalanceService';
import { bumpDbEpoch } from '@/db/resetEpoch';
import { getCategoryOrder, setCategoryOrder } from '@/categories/categoryOrder';
import { ensureSystemCategories } from '@/db/seed';

// BACKUP_VERSION is the backup FILE FORMAT version; schemaVersion records the DB schema it was dumped from.
// Older-schema backups import fine (missing columns sanitize to null/default); newer ones are rejected.
export const BACKUP_VERSION = 1;
export const SCHEMA_VERSION = schema.version;
// Schema is the source of truth for the table list.
export const TABLES = Object.keys(schema.tables);

type Raw = { id: string; [col: string]: unknown };
export type BackupData = { [table: string]: Raw[] };
// categoryOrder is optional: backups made before it existed simply leave the current order alone.
export type Backup = { version: number; schemaVersion: number; exportedAt: number; data: BackupData; categoryOrder?: string[] };

// Dangling refs are rejected (never silently repaired) so the user keeps their current data.
type Fk = { table: string; col: string; target: string; optional?: boolean; when?: (r: any) => boolean };
const FKS: Fk[] = [
  { table: 'transactions', col: 'category_id', target: 'categories' },
  { table: 'transactions', col: 'account_ref', target: 'own_accounts', when: r => r.account_ref_type === 'own_account', optional: true },
  { table: 'transactions', col: 'counterparty_contact_id', target: 'contacts', optional: true },
  { table: 'transactions', col: 'bill_split_id', target: 'bill_splits', optional: true },
  { table: 'budgets', col: 'category_id', target: 'categories' },
  { table: 'category_merchant_map', col: 'category_id', target: 'categories' },
  { table: 'contacts', col: 'default_category_id', target: 'categories', optional: true },
  { table: 'receivables', col: 'contact_id', target: 'contacts', optional: true },
  { table: 'receivables', col: 'bill_split_id', target: 'bill_splits', optional: true },
  { table: 'bill_split_items', col: 'bill_split_id', target: 'bill_splits' },
  { table: 'bill_split_participants', col: 'bill_split_id', target: 'bill_splits' },
  { table: 'bill_split_participants', col: 'linked_contact_id', target: 'contacts', optional: true },
  { table: 'bill_split_item_assignments', col: 'item_id', target: 'bill_split_items' },
  { table: 'bill_split_item_assignments', col: 'participant_id', target: 'bill_split_participants' },
];

export async function dumpAll(db: Database): Promise<BackupData> {
  const data: BackupData = {};
  for (const t of TABLES) data[t] = (await db.get(t).query().fetch()).map(r => ({ ...r._raw }) as Raw);
  return data;
}

export function serializeBackup(data: BackupData, categoryOrder?: string[]): string {
  return JSON.stringify({ version: BACKUP_VERSION, schemaVersion: SCHEMA_VERSION, exportedAt: Date.now(), data, categoryOrder });
}

export type ParseResult = { ok: true; backup: Backup } | { ok: false; error: string };

export function parseBackup(json: string): ParseResult {
  let j: any;
  try { j = JSON.parse(json); } catch { return { ok: false, error: 'Not a valid backup file (unreadable JSON).' }; }
  if (!j || typeof j !== 'object' || j.version !== BACKUP_VERSION) return { ok: false, error: 'Unsupported backup version.' };
  if (j.schemaVersion !== undefined && (!Number.isInteger(j.schemaVersion) || j.schemaVersion > SCHEMA_VERSION)) {
    return { ok: false, error: 'This backup comes from a newer version of Kosh. Update the app first.' };
  }
  if (!j.data || typeof j.data !== 'object' || Array.isArray(j.data)) return { ok: false, error: 'Backup has no data.' };
  if (j.categoryOrder !== undefined && !(Array.isArray(j.categoryOrder) && j.categoryOrder.every((x: unknown) => typeof x === 'string'))) {
    return { ok: false, error: 'Backup category order is malformed.' };
  }
  const ids: { [t: string]: Set<string> } = {};
  for (const [table, rows] of Object.entries<any>(j.data)) {
    if (!TABLES.includes(table)) return { ok: false, error: `Unknown table "${table}" in backup.` };
    if (!Array.isArray(rows)) return { ok: false, error: `Table "${table}" is malformed.` };
    ids[table] = new Set();
    for (const r of rows) {
      if (!r || typeof r.id !== 'string' || !r.id) return { ok: false, error: `A record in "${table}" has no id.` };
      if (ids[table].has(r.id)) return { ok: false, error: `Duplicate id in "${table}".` };
      ids[table].add(r.id);
    }
  }
  // Legacy: needs_review captures used to store category_id ''; map them to the backup's own 'uncategorized' category.
  const legacy = (j.data.transactions ?? []).filter((r: any) => r.category_id === '');
  if (legacy.length) {
    const unc = (j.data.categories ?? []).find((c: any) => c?.system_key === 'uncategorized');
    if (!unc) return { ok: false, error: 'A record in "transactions" points to a missing categories entry.' };
    for (const r of legacy) r.category_id = unc.id;
  }
  for (const { table, col, target, optional, when } of FKS) {
    for (const r of j.data[table] ?? []) {
      if (when && !when(r)) continue;
      if (optional && (r[col] == null || r[col] === '')) continue;
      if (!ids[target]?.has(r[col])) return { ok: false, error: `A record in "${table}" points to a missing ${target} entry.` };
    }
  }
  return { ok: true, backup: j };
}

async function restore(db: Database, data: BackupData): Promise<void> {
  await db.unsafeResetDatabase();
  const prepared = TABLES.flatMap(t => (data[t] ?? []).map(raw => db.get(t).prepareCreateFromDirtyRaw({ ...raw, _status: 'created', _changed: '' })));
  await db.batch(...prepared);
}

/**
 * REPLACE import. Raw restore: no seeder, no capture side effects. `snapshot` persists the current DB
 * (data-loss guard) BEFORE the wipe; if the batch fails afterwards the in-memory dump is restored and the ORIGINAL error rethrown.
 * If that rollback also fails, the DB is left wiped and the snapshot file is the recovery path (message says so).
 * shortcut: whole backup held in memory, fine for personal-scale data; stream if it grows large.
 */
export async function importReplace(db: Database, json: string, snapshot: (currentJson: string) => void | Promise<void>): Promise<void> {
  const parsed = parseBackup(json);
  if (!parsed.ok) throw new Error(parsed.error);
  let wiped = false;
  const currentOrder = await getCategoryOrder();
  try {
    await db.write(async () => {
      const current = await dumpAll(db);
      // Data-loss guard: an empty DB must never overwrite (and so destroy) an existing recovery snapshot.
      if ((current.transactions?.length ?? 0) > 0 || (current.own_accounts?.length ?? 0) > 0) await snapshot(serializeBackup(current, currentOrder));
      wiped = true;
      try {
        await restore(db, parsed.backup.data);
      } catch (e) {
        try { await restore(db, current); } catch (e2) {
          console.error('import rollback failed', e2);
          if (e instanceof Error) e.message += ' (Rollback also failed: use "Restore pre-import snapshot" in Settings to recover your data.)';
        }
        throw e;
      }
    });
  } finally {
    if (wiped) bumpDbEpoch(); // reset killed live subscriptions (success or rollback)
  }
  if (parsed.backup.categoryOrder) await setCategoryOrder(parsed.backup.categoryOrder);
  await ensureSystemCategories(db); // an older backup has no Money Received yet
  await recomputeAll(db);
}
