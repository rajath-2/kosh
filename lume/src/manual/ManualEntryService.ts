import type { Database } from '@nozbe/watermelondb';
import { database as defaultDatabase } from '@/db';
import { checkOverspend } from '@/budgets/OverspendNotifier';
import { recomputeForAccounts } from '@/accounts/BalanceService';
import type Transaction from '@/db/models/Transaction';

export type UiDirection = 'expense' | 'income' | 'transfer';
export const mapUiDirection = (d: UiDirection): 'debit' | 'credit' => (d === 'income' ? 'credit' : 'debit');

export interface ManualEntryInput {
  uiDirection: UiDirection; amountPaise: number; merchant: string;
  categoryId: string; accountId: string | null; counterpartyAccountId: string | null;
  date: Date; description?: string;
}

type ManualRow = Pick<Transaction, 'rawCaptureText' | 'captureChannel' | 'sourcePackage' | 'amount' | 'direction'
  | 'merchantRaw' | 'categoryId' | 'confidence' | 'status' | 'accountRef' | 'accountRefType' | 'occurredAt'>;

/** Pure row-builder. Manual entries are always categorized (spec §3.8), transfers included. Ids/links are set at write time. */
export function buildManualRows(input: ManualEntryInput): ManualRow[] {
  const mk = (over: Partial<ManualRow>): ManualRow => ({
    rawCaptureText: input.description ?? input.merchant, captureChannel: 'manual_entry', sourcePackage: 'manual_entry',
    amount: input.amountPaise, direction: mapUiDirection(input.uiDirection), merchantRaw: input.merchant,
    categoryId: input.categoryId, confidence: 1, status: 'categorized',
    accountRef: input.accountId, accountRefType: input.accountId ? 'own_account' : null, occurredAt: input.date,
    ...over,
  });
  const primary = mk({});
  if (input.uiDirection !== 'transfer' || !input.counterpartyAccountId) return [primary];
  return [primary, mk({ direction: 'credit', accountRef: input.counterpartyAccountId, accountRefType: 'own_account' })];
}

/** Both legs (if any) are created and linked both ways in ONE batch. Recomputes balances after. */
export async function createManualEntry(input: ManualEntryInput, db: Database = defaultDatabase): Promise<void> {
  const [primaryFields, creditFields] = buildManualRows(input);
  const txns = db.get<Transaction>('transactions');
  let primaryId = '';
  await db.write(async () => {
    const primary = txns.prepareCreate(t => { Object.assign(t, primaryFields); });
    const prepared = [primary];
    if (creditFields) {
      // shortcut: writes primary's raw link before batch (prepared records can't be updated) — revisit if WatermelonDB offers a pre-batch link API.
      prepared.push(txns.prepareCreate(t => {
        Object.assign(t, creditFields); t.linkedTransactionId = primary.id;
        (primary._raw as Record<string, unknown>).linked_transaction_id = t.id;
      }));
    }
    await db.batch(...prepared);
    primaryId = primary.id;
  });
  await checkOverspend(primaryId, db);
  // Rows are saved; a stale balance self-heals on the next recompute, so never fail the save.
  try { await recomputeForAccounts([primaryFields.accountRef, creditFields?.accountRef], db); }
  catch (e) { console.error('balance recompute failed', e); }
}
