import { Q, Database } from '@nozbe/watermelondb';
import { database as defaultDatabase } from '@/db';
import Transaction from '@/db/models/Transaction';
import Category from '@/db/models/Category';
import OwnAccount from '@/db/models/OwnAccount';
import { ParsedCapture } from '@/capture/types';
import { tryDirectMatch } from './directMatch';
import { findPair } from './PairMatcher';
import { cancelFallback } from '@/notifications/FallbackNotifier';

export const PAIR_WINDOW_MS = 5 * 60 * 1000;

export async function systemCategoryId(systemKey: string, db: Database = defaultDatabase): Promise<string> {
  const cat = await db.get<Category>('categories').query(Q.where('system_key', systemKey)).fetch();
  if (!cat[0]) throw new Error(`system category missing: ${systemKey}`);
  return cat[0].id;
}

/** Direct match while the ParsedCapture is in hand. Sets category/status only — never account_ref. Returns true on match. */
export async function applyDirectMatch(transactionId: string, parsed: ParsedCapture, db: Database = defaultDatabase): Promise<boolean> {
  const own = await db.get<OwnAccount>('own_accounts').query().fetch();
  const txn = await db.get<Transaction>('transactions').find(transactionId);
  if (!tryDirectMatch(parsed, own, txn.accountRef)) return false;
  const internalId = await systemCategoryId('internal_transfer', db);
  await db.write(async () => {
    await txn.update(t => { t.categoryId = internalId; t.status = 'categorized'; });
  });
  await cancelFallbacks([transactionId]);
  return true;
}

/**
 * Idempotent: linked rows never re-pair. Candidates include direct-matched (internal_transfer, unlinked) rows so
 * their other leg can still pair. Query + pairing run INSIDE the write so concurrent runs serialize.
 * Balances are Task 18's.
 */
export async function runPairMatching(db: Database = defaultDatabase): Promise<void> {
  const txns = db.get<Transaction>('transactions');
  const internalId = await systemCategoryId('internal_transfer', db);
  const linked: string[] = [];
  await db.write(async () => {
    const candidates = await txns.query(
      Q.where('account_ref_type', 'own_account'),
      Q.where('linked_transaction_id', null),
      Q.or(Q.where('status', 'needs_review'), Q.where('category_id', internalId)),
    ).fetch();
    const byId = new Map(candidates.map(t => [t.id, t]));
    const rows = candidates.map(t => ({
      id: t.id, amount: t.amount, direction: t.direction, accountRef: t.accountRef,
      accountRefType: t.accountRefType, linkedTransactionId: null as string | null,
      occurredAt: t.occurredAt.getTime(),
    }));
    for (let pair = findPair(rows, PAIR_WINDOW_MS); pair; pair = findPair(rows, PAIR_WINDOW_MS)) {
      const { debitId, creditId } = pair;
      await db.batch(
        byId.get(debitId)!.prepareUpdate(t => { t.categoryId = internalId; t.status = 'categorized'; t.linkedTransactionId = creditId; }),
        byId.get(creditId)!.prepareUpdate(t => { t.categoryId = internalId; t.status = 'categorized'; t.linkedTransactionId = debitId; }),
      );
      linked.push(debitId, creditId);
      for (const r of rows) if (r.id === debitId) r.linkedTransactionId = creditId; else if (r.id === creditId) r.linkedTransactionId = debitId;
    }
  });
  await cancelFallbacks(linked);
}

// Linked rows no longer need review; a stale notification would only be dismissed as 'stale' on press.
async function cancelFallbacks(ids: string[]): Promise<void> {
  for (const id of ids) {
    try { await cancelFallback(id); } catch (e) { console.error('fallback cancel failed', e); }
  }
}
