import { appSchema } from '@nozbe/watermelondb';
import { schema } from '../schema';
import { migrations } from '../migrations';

test('schema version is 4', () => expect(schema.version).toBe(4));

test('transactions has required indexed columns', () => {
  const t = schema.tables.transactions;
  expect(t.columns.status.isIndexed).toBe(true);
  expect(t.columns.occurred_at.isIndexed).toBe(true);
  expect(t.columns.category_id.isIndexed).toBe(true);
  expect(t.columns.upi_ref_no.isIndexed).toBe(true);
});

test('transactions has source-attribution + counterparty + bill-split columns', () => {
  const cols = schema.tables.transactions.columns;
  expect(cols.account_ref).toBeDefined();
  expect(cols.account_ref_type).toBeDefined();
  expect(cols.counterparty_contact_id).toBeDefined(); // money-sent counterparty — NEVER account_ref
  expect(cols.bill_split_id).toBeDefined();           // reconciled original bill capture
});

test('all 12 tables present', () => {
  expect(Object.keys(schema.tables).sort()).toEqual([
    'bill_split_item_assignments', 'bill_split_items', 'bill_split_participants',
    'bill_splits', 'budgets', 'capture_templates', 'categories', 'category_merchant_map',
    'contacts', 'own_accounts', 'receivables', 'transactions',
  ].sort());
});

test('latest migration targets the schema version: capture_sources column + capture_templates table', () => {
  const last = (migrations as any).sortedMigrations.at(-1);
  expect(last.toVersion).toBe(schema.version);
  expect(last.steps[0].columns[0].name).toBe('capture_sources');
  expect(last.steps[1].schema.name).toBe('capture_templates');
});
