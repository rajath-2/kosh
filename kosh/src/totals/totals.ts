import { monthKey } from '@/lib/month';
import type { SystemKey } from '@/db/models/Category';

export interface TotalsRow {
  categoryId: string; direction: string; amount: number; status: string;
  billSplitId: string | null; occurredAt: Date; isRefund?: boolean | null; refundFor?: Date | null;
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

/** What a row adds to spending: a spend counts up, a refund takes its amount back off, anything else is 0. */
export function spendAmount(row: TotalsRow, systemKeyById: SystemKeyById): number {
  if (row.isRefund && row.direction === 'credit') return -row.amount;
  return isSpend(row, systemKeyById) ? row.amount : 0;
}

/** The date a row counts as spending on: a refund belongs to the payment it undoes, not to the day the money came back. */
export const spendDate = (row: TotalsRow): Date => (row.isRefund && row.refundFor) || row.occurredAt;

export const monthlySpend = (rows: TotalsRow[], month: string, systemKeyById: SystemKeyById): number =>
  rows.filter(r => monthKey(spendDate(r)) === month).reduce((s, r) => s + spendAmount(r, systemKeyById), 0);

/** Per-category (budget) spend: needs_review rows don't count until categorized. */
export const categorySpend = (rows: TotalsRow[], categoryId: string, month: string, systemKeyById: SystemKeyById): number =>
  rows.filter(r => r.categoryId === categoryId && r.status === 'categorized' && monthKey(spendDate(r)) === month)
    .reduce((s, r) => s + spendAmount(r, systemKeyById), 0);
