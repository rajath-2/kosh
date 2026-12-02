export type TransferTxn = {
  id: string; amount: number; direction: 'debit' | 'credit'; occurredAt: Date;
  categoryKey: string | null; linkedId: string | null; accountRef: string | null;
  contactId: string | null; merchantRaw: string;
};
export type TransferFilter = 'all' | 'internal' | 'sent' | 'received';
export type TransferItem =
  | { kind: 'internal'; id: string; amount: number; occurredAt: Date; fromRef: string | null; toRef: string | null }
  | { kind: 'sent' | 'received'; id: string; amount: number; occurredAt: Date; contactId: string | null; merchantRaw: string };

/**
 * Collapses rows (any order) into one item per transfer pair; unpaired internal rows stay single (other side null).
 * Any other incoming money is 'received', except settlement rows (bill-split bookkeeping, not money in). Newest first.
 */
export function buildTransferItems(rows: TransferTxn[], filter: TransferFilter = 'all'): TransferItem[] {
  const byId = new Map(rows.map(r => [r.id, r]));
  const used = new Set<string>();
  const out: TransferItem[] = [];
  for (const r of rows) {
    if (used.has(r.id)) continue;
    used.add(r.id);
    if (r.categoryKey === 'money_sent') {
      out.push({ kind: 'sent', id: r.id, amount: r.amount, occurredAt: r.occurredAt, contactId: r.contactId, merchantRaw: r.merchantRaw });
    } else if (r.categoryKey === 'internal_transfer') {
      const other = r.linkedId ? byId.get(r.linkedId) : undefined;
      // Only collapse a true reciprocal pair with opposite directions.
      const pair = other && !used.has(other.id) && other.linkedId === r.id && other.direction !== r.direction ? other : undefined;
      if (pair) used.add(pair.id);
      const debit = r.direction === 'debit' ? r : pair;
      const credit = r.direction === 'credit' ? r : pair;
      out.push({
        // Stable regardless of arrival order: the debit leg's id and the earlier timestamp.
        kind: 'internal', id: (debit ?? r).id, amount: r.amount,
        occurredAt: pair && pair.occurredAt < r.occurredAt ? pair.occurredAt : r.occurredAt,
        fromRef: debit?.accountRef ?? null, toRef: credit?.accountRef ?? null,
      });
    } else if (r.direction === 'credit' && r.categoryKey !== 'settlement') {
      out.push({ kind: 'received', id: r.id, amount: r.amount, occurredAt: r.occurredAt, contactId: r.contactId, merchantRaw: r.merchantRaw });
    }
  }
  const keep = filter === 'all' ? out : out.filter(i => i.kind === filter);
  return keep.sort((a, b) => b.occurredAt.getTime() - a.occurredAt.getTime());
}
