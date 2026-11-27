import { monthKey } from '@/lib/month';
import type { SystemKey } from '@/db/models/Category';

export interface TotalsRow {
  categoryId: string; direction: string; amount: number; status: string;
  billSplitId: string | null; occurredAt: Date;
}
export type SystemKeyById = Record<string, SystemKey | undefined>;

/** Single source of truth for what counts as spend (Budgets, Home, Trends).
 *  Debits only; transfers, settlements and reconciled bill captures are excluded;
 *  money_sent and needs_review rows count. */
export function isSpend(row: TotalsRow, systemKeyById: SystemKeyById): boolean {
  if (row.direction !== 'debit' || row.billSplitId) return false;
  const k = systemKeyById[row.categoryId];
  return k !== 'internal_transfer' && k !== 'settlement';
}

export const monthlySpend = (rows: TotalsRow[], month: string, systemKeyById: SystemKeyById): number =>
  rows.filter(r => monthKey(r.occurredAt) === month && isSpend(r, systemKeyById)).reduce((s, r) => s + r.amount, 0);

/** Per-category (budget) spend: needs_review rows don't count until categorized. */
export const categorySpend = (rows: TotalsRow[], categoryId: string, month: string, systemKeyById: SystemKeyById): number =>
  rows.filter(r => r.categoryId === categoryId && r.status === 'categorized' && monthKey(r.occurredAt) === month && isSpend(r, systemKeyById))
    .reduce((s, r) => s + r.amount, 0);
