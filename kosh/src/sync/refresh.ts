import type { Database } from '@nozbe/watermelondb';
import { database as defaultDatabase } from '@/db';
import { recomputeAll } from '@/accounts/BalanceService';
import { runPairMatching } from '@/transfers/TransferService';

/**
 * Pull to refresh: re-derive what Home/History show from the ledger. Each step is independent and never rejects,
 * so the refresh spinner always stops. `categorize` defaults to the on-device model batch (a no-op without a model).
 */
export async function refreshAll(db: Database = defaultDatabase, categorize?: () => Promise<unknown>): Promise<void> {
  const step = (name: string, run: () => Promise<unknown>) => run().catch(e => console.error(`refresh: ${name} failed`, e));
  const runCategorize = categorize ?? (async () => (await import('@/categorization/CategorizationEngine')).categorizationEngine.runBatch());
  await step('pair matching', () => runPairMatching(db));
  await step('balances', () => recomputeAll(db));
  await step('categorization', runCategorize);
}
