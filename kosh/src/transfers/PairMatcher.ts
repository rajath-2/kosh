export interface TxnRow {
  id: string; amount: number; direction: 'debit' | 'credit';
  accountRef: string | null; accountRefType: string | null;
  linkedTransactionId: string | null; occurredAt: number; upiRefNo?: string | null;
}

// Closest-in-time debit+credit pair across DIFFERENT own accounts.
export function findPair(txns: TxnRow[], windowMs: number): { debitId: string; creditId: string } | null {
  const free = txns.filter(t => t.accountRefType === 'own_account' && t.accountRef && !t.linkedTransactionId && t.amount > 0);
  const debits = free.filter(t => t.direction === 'debit');
  const credits = free.filter(t => t.direction === 'credit');

  let best: { debitId: string; creditId: string; delta: number } | null = null;
  for (const d of debits) {
    for (const c of credits) {
      if (d.amount !== c.amount) continue;
      if (d.accountRef === c.accountRef) continue; // same account = not a transfer between your accounts
      const delta = Math.abs(d.occurredAt - c.occurredAt);
      // Both banks quote the same UPI ref for one transfer, however late the second SMS came.
      if (delta > windowMs && !(d.upiRefNo && d.upiRefNo === c.upiRefNo)) continue;
      if (!best || delta < best.delta) best = { debitId: d.id, creditId: c.id, delta };
    }
  }
  return best ? { debitId: best.debitId, creditId: best.creditId } : null;
}
