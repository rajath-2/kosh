import { makeTestDb } from '@/test/db';
import { dumpAll, importReplace, parseBackup, serializeBackup, TABLES, SCHEMA_VERSION } from '../BackupService';
import { addReceivable } from '@/receivables/ReceivableService';
import { nudgeDue, NUDGE_MS } from '../BackupNudge';
import type Transaction from '@/db/models/Transaction';

const now = 1_700_000_000_000;
async function seeded() {
  const db = await makeTestDb();
  const cat = (await db.get('categories').query().fetch())[0];
  await db.write(async () => {
    await db.get<any>('own_accounts').create(a => { a._raw.id = 'acc1'; a.label = 'HDFC'; a.type = 'bank'; a.openingBalance = 1000; });
    await db.get<Transaction>('transactions').create(t => {
      t._raw.id = 't1'; t.amount = 500; t.direction = 'debit'; t.categoryId = cat.id; t.accountRef = 'acc1'; t.accountRefType = 'own_account';
      t.rawCaptureText = 'x'; t.captureChannel = 'manual_entry'; t.sourcePackage = 'p'; t.merchantRaw = 'm'; t.status = 'categorized'; t.occurredAt = new Date(now);
    });
  });
  return { db, cat };
}

test('tables come from the schema', () => { expect(TABLES).toContain('own_accounts'); expect(TABLES.length).toBeGreaterThanOrEqual(10); });

test('serialize→parse roundtrip', async () => {
  const { db } = await seeded();
  const r = parseBackup(serializeBackup(await dumpAll(db)));
  expect(r.ok && r.backup.version).toBe(1);
  expect(r.ok && r.backup.schemaVersion).toBe(SCHEMA_VERSION);
  expect(r.ok && r.backup.data.transactions).toHaveLength(1);
});

const mk = (data: any, extra: any = {}) => JSON.stringify({ version: 1, schemaVersion: 2, exportedAt: 1, data, ...extra });
test.each([
  ['malformed', 'not json'],
  ['wrong version', '{"version":2,"data":{}}'],
  ['newer schema', mk({}, { schemaVersion: SCHEMA_VERSION + 1 })],
  ['unknown table', mk({ nope: [] })],
  ['missing id', mk({ categories: [{ name: 'a' }] })],
  ['duplicate id', mk({ categories: [{ id: 'a' }, { id: 'a' }] })],
  ['dangling contact default category', mk({ categories: [{ id: 'c' }], contacts: [{ id: 'k', default_category_id: 'zzz' }] })],
  ['dangling split child', mk({ bill_split_items: [{ id: 'i', bill_split_id: 'nope' }] })],
  ['dangling assignment', mk({ bill_splits: [{ id: 's' }], bill_split_items: [{ id: 'i', bill_split_id: 's' }], bill_split_item_assignments: [{ id: 'a', item_id: 'i', participant_id: 'p' }] })],
  ['dangling account_ref', mk({ categories: [{ id: 'c' }], transactions: [{ id: 't', category_id: 'c', account_ref: 'gone', account_ref_type: 'own_account' }] })],
  ['dangling category', mk({ categories: [{ id: 'c' }], transactions: [{ id: 't', category_id: 'zzz' }] })],
  ['malformed category order', mk({}, { categoryOrder: 'a,b' })],
])('rejects %s', (_n, json) => { expect(parseBackup(json).ok).toBe(false); });

test('category order travels with the backup; old backups leave it alone', async () => {
  const { getCategoryOrder, setCategoryOrder } = require('@/categories/categoryOrder');
  const { db } = await seeded();
  const json = serializeBackup(await dumpAll(db), ['b', 'a']);
  await setCategoryOrder(['x']);
  await importReplace(await makeTestDb(), json, () => {});
  expect(await getCategoryOrder()).toEqual(['b', 'a']);
  await importReplace(await makeTestDb(), serializeBackup(await dumpAll(db)), () => {});
  expect(await getCategoryOrder()).toEqual(['b', 'a']);
});

test('import replaces data, preserves ids, snapshots first, recomputes balances', async () => {
  const src = await seeded();
  const json = serializeBackup(await dumpAll(src.db));
  const dst = await makeTestDb();
  await dst.write(async () => { await dst.get<any>('own_accounts').create(a => { a.label = 'old'; a.type = 'bank'; }); });
  const snaps: string[] = [];
  await importReplace(dst, json, s => { snaps.push(s); });
  expect(snaps).toHaveLength(1);
  expect(JSON.parse(snaps[0]).data.own_accounts[0].label).toBe('old');
  const accs = await dst.get<any>('own_accounts').query().fetch();
  expect(accs.map(a => a.id)).toEqual(['acc1']);
  expect(accs[0].currentBalance).toBe(500); // 1000 opening - 500 debit
  expect((await dst.get('categories').query().fetch()).length).toBe((await src.db.get('categories').query().fetch()).length);
  expect((await dst.get('transactions').query().fetch())[0].id).toBe('t1');
});

test('schema-1 backup (no opening_balance) imports with null', async () => {
  const dst = await makeTestDb();
  const json = mk({ categories: [{ id: 'c1', name: 'x', system_key: null }], own_accounts: [{ id: 'a1', label: 'L', type: 'bank' }] }, { schemaVersion: 1 });
  await importReplace(dst, json, () => {});
  expect((await dst.get<any>('own_accounts').find('a1')).openingBalance).toBeNull();
});

test('invalid file never wipes current data', async () => {
  const { db } = await seeded();
  const snap = jest.fn();
  await expect(importReplace(db, 'garbage', snap)).rejects.toThrow();
  expect(snap).not.toHaveBeenCalled();
  expect(await db.get('transactions').query().fetchCount()).toBe(1);
});

test('batch failure after reset restores the previous data', async () => {
  const { db } = await seeded();
  const json = mk({ categories: [{ id: 'c1', name: 'x' }] });
  const real = db.batch.bind(db);
  let n = 0;
  jest.spyOn(db, 'batch').mockImplementation((...a: any[]) => { if (n++ === 0) throw new Error('boom'); return real(...a); });
  await expect(importReplace(db, json, () => {})).rejects.toThrow('boom');
  expect(await db.get('transactions').query().fetchCount()).toBe(1);
  expect((await db.get<any>('own_accounts').find('acc1')).label).toBe('HDFC');
});

test('nudge window', () => {
  expect(nudgeDue(null, null, now)).toBe(true);
  expect(nudgeDue(now - NUDGE_MS + 1, null, now)).toBe(false);
  expect(nudgeDue(now - NUDGE_MS - 1, null, now)).toBe(true);
  expect(nudgeDue(now - NUDGE_MS - 1, now - 1000, now)).toBe(false); // dismissed resets timer
});

test('rollback that also fails rethrows the original error pointing at the snapshot', async () => {
  const { db } = await seeded();
  const err = jest.spyOn(console, 'error').mockImplementation(() => {});
  jest.spyOn(db, 'batch').mockImplementation(() => { throw new Error('boom'); });
  const { bumpDbEpoch: _b, getDbEpoch } = require('@/db/resetEpoch');
  const before = getDbEpoch();
  await expect(importReplace(db, mk({ categories: [{ id: 'c1', name: 'x' }] }), () => {})).rejects.toThrow(/boom.*snapshot/);
  expect(getDbEpoch()).toBe(before + 1);
  err.mockRestore();
});

test('imported rows are visible even if the backup carried deleted status', async () => {
  const dst = await makeTestDb();
  await importReplace(dst, mk({ categories: [{ id: 'c1', name: 'x', _status: 'deleted', _changed: 'name' }] }), () => {});
  expect((await dst.get('categories').query().fetch()).map(c => c.id)).toContain('c1');
});

test('empty DB never overwrites an existing snapshot (snapshot callback not invoked)', async () => {
  const db = await makeTestDb();
  const snap = jest.fn();
  await importReplace(db, serializeBackup(await dumpAll(db)), snap);
  expect(snap).not.toHaveBeenCalled();
  const { db: full } = await seeded();
  await importReplace(full, serializeBackup(await dumpAll(db)), snap);
  expect(snap).toHaveBeenCalledTimes(1);
});

test('round trip restores an ingested needs_review row and maps a legacy empty category_id to uncategorized', async () => {
  const { db } = await seeded();
  const { CaptureService } = require('@/capture/CaptureService');
  const ingested = await new CaptureService(db).ingest('sms', 'UNKNOWN', 'gibberish', now);
  const unc = (await db.get<any>('categories').query().fetch()).find((c: any) => c.systemKey === 'uncategorized');
  expect(ingested.categoryId).toBe(unc.id);
  await db.write(() => db.get<Transaction>('transactions').create(t => {
    t._raw.id = 'legacy'; t.amount = 100; t.direction = 'debit'; t.rawCaptureText = 'x'; t.captureChannel = 'sms'; t.sourcePackage = 'p';
    t.merchantRaw = 'm'; t.status = 'needs_review'; t.occurredAt = new Date(now); (t._raw as any).category_id = '';
  }));
  const dst = await makeTestDb();
  await importReplace(dst, serializeBackup(await dumpAll(db)), () => {});
  const got = await dst.get<Transaction>('transactions').query().fetch();
  expect(got).toHaveLength(3);
  for (const id of [ingested.id, 'legacy']) {
    const t = got.find(x => x.id === id)!;
    expect([t.categoryId, t.status]).toEqual([unc.id, 'needs_review']);
  }
});

test('legacy empty category_id without an uncategorized category is rejected', () => {
  expect(parseBackup(mk({ categories: [{ id: 'c' }], transactions: [{ id: 't', category_id: '' }] })).ok).toBe(false);
});

test('receivables roundtrip; dangling contact/bill_split refs rejected; schema-2 backup without the table imports', async () => {
  const db = await makeTestDb();
  await addReceivable({ personName: 'Ramesh', amount: 5000 }, db);
  const data = await dumpAll(db);
  expect(data.receivables).toHaveLength(1);
  const dst = await makeTestDb();
  await importReplace(dst, serializeBackup(data), () => {});
  expect(await dst.get('receivables').query().fetchCount()).toBe(1);
  const bad = (col: string) => parseBackup(mk({ receivables: [{ id: 'r1', person_name: 'x', amount: 1, amount_repaid: 0, source: 'manual', [col]: 'nope' }] }));
  expect(bad('contact_id').ok).toBe(false);
  expect(bad('bill_split_id').ok).toBe(false);
  await importReplace(dst, mk({ categories: [{ id: 'c1', name: 'x', system_key: null }] }), () => {}); // no receivables key (schema 2)
  expect(await dst.get('receivables').query().fetchCount()).toBe(0);
});
