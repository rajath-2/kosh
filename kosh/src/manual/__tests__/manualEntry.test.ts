import { Q } from '@nozbe/watermelondb';
import { mapUiDirection, buildManualRows, createManualEntry } from '../ManualEntryService';
import { makeTestDb } from '@/test/db';
import type Transaction from '@/db/models/Transaction';

const base = { amountPaise: 500000, merchant: 'Savings to Checking', categoryId: 'internal-cat', accountId: 'a1', date: new Date(2026, 7, 1) };

test('UI direction maps to schema direction', () => {
  expect(mapUiDirection('expense')).toBe('debit');
  expect(mapUiDirection('transfer')).toBe('debit');
  expect(mapUiDirection('income')).toBe('credit');
});

test('manual transfer without counterparty is a single categorized debit', () => {
  const rows = buildManualRows({ ...base, uiDirection: 'transfer', counterpartyAccountId: null });
  expect(rows).toHaveLength(1);
  expect(rows[0]).toMatchObject({ status: 'categorized', direction: 'debit', categoryId: 'internal-cat', accountRef: 'a1', accountRefType: 'own_account', captureChannel: 'manual_entry' });
  expect(rows[0].occurredAt).toEqual(base.date);
});

test('manual transfer with counterparty builds debit + credit legs', () => {
  const rows = buildManualRows({ ...base, uiDirection: 'transfer', counterpartyAccountId: 'a2' });
  expect(rows).toHaveLength(2);
  expect(rows[0]).toMatchObject({ direction: 'debit', accountRef: 'a1', categoryId: 'internal-cat', status: 'categorized' });
  expect(rows[1]).toMatchObject({ direction: 'credit', accountRef: 'a2', categoryId: 'internal-cat', status: 'categorized', amount: 500000 });
});

test('createManualEntry links both transfer legs to each other in the DB', async () => {
  const db = await makeTestDb();
  await createManualEntry({ ...base, uiDirection: 'transfer', counterpartyAccountId: 'a2' }, db);
  const all = await db.get<Transaction>('transactions').query(Q.sortBy('direction', Q.asc)).fetch();
  const credit = all.find(t => t.direction === 'credit')!; const debit = all.find(t => t.direction === 'debit')!;
  expect(all).toHaveLength(2);
  expect(debit.linkedTransactionId).toBe(credit.id);
  expect(credit.linkedTransactionId).toBe(debit.id);
  expect(credit.accountRef).toBe('a2');
});

test('createManualEntry expense writes one unlinked row', async () => {
  const db = await makeTestDb();
  await createManualEntry({ ...base, uiDirection: 'expense', counterpartyAccountId: null }, db);
  const all = await db.get<Transaction>('transactions').query().fetch();
  expect(all).toHaveLength(1);
  expect(all[0].linkedTransactionId).toBeNull();
  expect(all[0].amount).toBe(500000);
});
