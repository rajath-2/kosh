import { findContactMatch, buildLabelUpdate, labelRecipient, applyContactMatch, deleteContact } from '../ContactService';
import { CaptureService } from '@/capture/CaptureService';
import { systemCategoryId } from '@/transfers/TransferService';
import { addReceivable } from '@/receivables/ReceivableService';
import { makeTestDb } from '@/test/db';
import { parseForSource } from '@/capture/parsers';
import type Transaction from '@/db/models/Transaction';

// No debit parser exists yet (only credit templates collected), so stub the parser for the ingest path.
jest.mock('@/capture/parsers');

test('debit to a labeled contact VPA matches for money_sent', () => {
  const contacts = [{ id: 'c1', vpaOrAccountRef: 'ramesh@ybl', usedForMoneySent: true }];
  expect(findContactMatch('ramesh@ybl', contacts)).toBe('c1');
});
test('unlabeled VPA returns null', () => {
  expect(findContactMatch('stranger@ybl', [])).toBeNull();
});
test('labeling writes counterparty_contact_id, NEVER account_ref', () => {
  const fields = buildLabelUpdate('c1', 'money-sent-cat');
  expect(fields).toEqual({ categoryId: 'money-sent-cat', status: 'categorized', confidence: 1.0, counterpartyContactId: 'c1' });
  expect(fields).not.toHaveProperty('accountRef');
  expect(fields).not.toHaveProperty('accountRefType');
});

async function mkTxn(db: any, o: { direction: 'debit' | 'credit'; merchantRaw: string; categoryId?: string }) {
  return db.write(() => db.get('transactions').create((t: Transaction) => {
    t.amount = 100; t.direction = o.direction; t.merchantRaw = o.merchantRaw; t.status = 'needs_review';
    t.rawCaptureText = 'x'; t.captureChannel = 'sms'; t.sourcePackage = 'p'; t.occurredAt = new Date(1000);
    t.accountRef = 'acc1'; t.accountRefType = 'own_account';
    if (o.categoryId) t.categoryId = o.categoryId;
  })) as Promise<Transaction>;
}

test('labelRecipient then applyContactMatch: debit tagged money_sent, account_ref preserved; credit and internal skipped', async () => {
  const db = await makeTestDb();
  const moneySent = await systemCategoryId('money_sent', db);
  const internal = await systemCategoryId('internal_transfer', db);
  const first = await mkTxn(db, { direction: 'debit', merchantRaw: 'ramesh@ybl' });
  await labelRecipient(first.id, { label: 'Ramesh', vpaOrAccountRef: 'ramesh@ybl' }, db);
    expect(first.categoryId).toBe(moneySent);
  expect(first.counterpartyContactId).toBeTruthy();
  expect(first.accountRef).toBe('acc1');
  expect(first.accountRefType).toBe('own_account');

  const debit = await mkTxn(db, { direction: 'debit', merchantRaw: 'ramesh@ybl' });
  expect(await applyContactMatch(debit.id, db)).toBe(true);
  expect(debit.categoryId).toBe(moneySent);
  expect(debit.counterpartyContactId).toBe(first.counterpartyContactId);
  expect(debit.accountRef).toBe('acc1');

  const credit = await mkTxn(db, { direction: 'credit', merchantRaw: 'ramesh@ybl' });
  expect(await applyContactMatch(credit.id, db)).toBe(false);
  const xfer = await mkTxn(db, { direction: 'debit', merchantRaw: 'ramesh@ybl', categoryId: internal });
  expect(await applyContactMatch(xfer.id, db)).toBe(false);
  expect(xfer.categoryId).toBe(internal);
});

test('ingest tags a debit to a labeled contact', async () => {
  const db = await makeTestDb();
  const seed = await mkTxn(db, { direction: 'debit', merchantRaw: 'seed' });
  await labelRecipient(seed.id, { label: 'Ramesh', vpaOrAccountRef: 'ramesh@ybl' }, db);
  const moneySent = await systemCategoryId('money_sent', db);
  (parseForSource as jest.Mock).mockReturnValue({ amount: 10000, direction: 'debit', merchantRaw: 'ramesh@ybl', timestamp: 1000 });
  const t = await new CaptureService(db).ingest('sms', 'S', 'x', Date.now());
  expect(t!.merchantRaw).toBe('ramesh@ybl');
  expect(t!.categoryId).toBe(moneySent);
  expect(t!.counterpartyContactId).toBeTruthy();
});

test('deleteContact nulls receivables.contact_id but keeps the person name', async () => {
  const db = await makeTestDb();
  const c = await db.write(() => db.get<any>('contacts').create((x: any) => { x.label = 'Ramesh'; x.vpaOrAccountRef = 'r@ybl'; x.usedForMoneySent = true; x.usedForBillSplit = false; x.isFamily = false; }));
  const r = await addReceivable({ personName: 'Ramesh', contactId: c.id, amount: 5000 }, db);
  await deleteContact(c.id, db);
  const row = await db.get<any>('receivables').find(r.id);
  expect(row.contactId).toBeNull();
  expect(row.personName).toBe('Ramesh');
});
