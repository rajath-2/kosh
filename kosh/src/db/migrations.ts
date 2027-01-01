import { schemaMigrations, addColumns, createTable } from '@nozbe/watermelondb/Schema/migrations';

// v2: ledger-derived balances. Pre-v2 onboarding balances lived in current_balance and are NOT carried over
// (opening_balance starts null = 0; the app was unreleased) — recompute overwrites current_balance.
export const migrations = schemaMigrations({
  migrations: [
    { toVersion: 2, steps: [addColumns({ table: 'own_accounts', columns: [{ name: 'opening_balance', type: 'number', isOptional: true }] })] },
    { toVersion: 3, steps: [createTable({ name: 'receivables', columns: [
      { name: 'person_name', type: 'string' },
      { name: 'contact_id', type: 'string', isOptional: true, isIndexed: true },
      { name: 'amount', type: 'number' },
      { name: 'amount_repaid', type: 'number' },
      { name: 'note', type: 'string', isOptional: true },
      { name: 'source', type: 'string' },
      { name: 'bill_split_id', type: 'string', isOptional: true, isIndexed: true },
      { name: 'created_at', type: 'number' },
      { name: 'settled_at', type: 'number', isOptional: true },
    ] })] },
    { toVersion: 4, steps: [
      addColumns({ table: 'transactions', columns: [{ name: 'capture_sources', type: 'string', isOptional: true }] }),
      createTable({ name: 'capture_templates', columns: [
        { name: 'source_key', type: 'string', isIndexed: true },
        { name: 'pattern', type: 'string' },
        { name: 'amount_first', type: 'boolean' },
        { name: 'direction', type: 'string' },
        { name: 'created_at', type: 'number' },
      ] }),
    ] },
    { toVersion: 5, steps: [addColumns({ table: 'transactions', columns: [{ name: 'note', type: 'string', isOptional: true }] })] },
    { toVersion: 6, steps: [
      addColumns({ table: 'transactions', columns: [
        { name: 'not_transfer', type: 'boolean', isOptional: true },
        { name: 'is_refund', type: 'boolean', isOptional: true },
        { name: 'merged_guess', type: 'string', isOptional: true },
        { name: 'repayment', type: 'string', isOptional: true },
      ] }),
      addColumns({ table: 'own_accounts', columns: [{ name: 'opening_at', type: 'number', isOptional: true }] }),
      addColumns({ table: 'categories', columns: [{ name: 'icon', type: 'string', isOptional: true }] }),
      addColumns({ table: 'receivables', columns: [{ name: 'i_owe', type: 'boolean', isOptional: true }] }),
    ] },
    { toVersion: 7, steps: [addColumns({ table: 'transactions', columns: [{ name: 'refund_for', type: 'number', isOptional: true }] })] },
  ],
});
