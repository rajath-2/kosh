// Tracker only: nothing here touches transactions, budgets or balances.
import { Q, type Database } from '@nozbe/watermelondb';
import { database } from '@/db';
import type Receivable from '@/db/models/Receivable';

type Money = { amount: number; amountRepaid: number; settledAt: Date | null };
type Row = Money & { personName: string; contactId: string | null };
// Settled (settledAt set) means nothing is outstanding; any unpaid remainder is written off, not lost: reopen restores it.
export const outstanding = (r: Money) => (r.settledAt ? 0 : r.amount - r.amountRepaid);
export const writtenOff = (r: Money) => (r.settledAt ? r.amount - r.amountRepaid : 0);
export const totalOutstanding = (rows: Money[]) => rows.reduce((s, r) => s + outstanding(r), 0);

export interface PersonSummary { personKey: string; name: string; outstanding: number; openCount: number; }
// Groups by contact id, else lowercased name. Settled rows contribute nothing; people with nothing outstanding are omitted.
export function summarizeByPerson(rows: Row[]): PersonSummary[] {
  const m = new Map<string, PersonSummary>();
  for (const r of rows) {
    const o = outstanding(r);
    if (o <= 0) continue;
    const key = r.contactId ?? r.personName.trim().toLowerCase();
    const cur = m.get(key) ?? { personKey: key, name: r.personName, outstanding: 0, openCount: 0 };
    cur.outstanding += o; cur.openCount++;
    m.set(key, cur);
  }
  return [...m.values()].sort((a, b) => b.outstanding - a.outstanding || a.name.localeCompare(b.name));
}

export const receivableKey = (r: { contactId: string | null; personName: string }) => r.contactId ?? r.personName.trim().toLowerCase();

export async function addReceivable(
  i: { personName: string; contactId?: string | null; amount: number; note?: string }, db: Database = database,
): Promise<Receivable> {
  const name = i.personName.trim();
  if (!name) throw new Error('Name is required');
  if (!Number.isSafeInteger(i.amount) || i.amount <= 0) throw new Error('Amount must be greater than zero');
  return db.write(() => db.get<Receivable>('receivables').create(r => {
    r.personName = name; r.contactId = i.contactId ?? null; r.amount = i.amount; r.amountRepaid = 0;
    r.note = i.note?.trim() || null; r.source = 'manual'; r.billSplitId = null; r.settledAt = null;
  }));
}

/** Rejects (never clamps) a repayment that is <= 0 or exceeds what is outstanding. */
export async function recordRepayment(id: string, amountPaise: number, db: Database = database): Promise<void> {
  await db.write(async () => {
    const r = await db.get<Receivable>('receivables').find(id);
    if (!Number.isSafeInteger(amountPaise) || amountPaise <= 0) throw new Error('Repayment must be greater than zero');
    if (amountPaise > outstanding(r)) throw new Error('Repayment exceeds the amount outstanding');
    await r.update(x => {
      x.amountRepaid = r.amountRepaid + amountPaise;
      if (x.amountRepaid === x.amount) x.settledAt = new Date();
    });
  });
}

export async function markSettled(id: string, db: Database = database): Promise<void> {
  await db.write(async () => {
    const r = await db.get<Receivable>('receivables').find(id);
    await r.update(x => { x.settledAt = x.settledAt ?? new Date(); }); // amountRepaid untouched: remainder is written off
  });
}

export async function reopen(id: string, db: Database = database): Promise<void> {
  await db.write(async () => {
    const r = await db.get<Receivable>('receivables').find(id);
    if (!r.settledAt) return;
    // Written off: keep repayments, so outstanding = amount - repaid.
    // Paid back in full: reopening means "they didn't actually pay" — reset, else it'd be an open entry owing ₹0.
    await r.update(x => { x.settledAt = null; if (x.amountRepaid >= x.amount) x.amountRepaid = 0; });
  });
}

export async function deleteReceivable(id: string, db: Database = database): Promise<void> {
  await db.write(async () => { await (await db.get<Receivable>('receivables').find(id)).destroyPermanently(); });
}

export const observeReceivables = (db: Database) =>
  db.get<Receivable>('receivables').query(Q.sortBy('created_at', Q.desc))
    .observeWithColumns(['amount', 'amount_repaid', 'settled_at', 'person_name', 'contact_id']);
