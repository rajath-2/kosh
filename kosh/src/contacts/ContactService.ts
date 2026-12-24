import { Q, Database } from '@nozbe/watermelondb';
import { database as defaultDatabase } from '@/db';
import Contact from '@/db/models/Contact';
import Transaction from '@/db/models/Transaction';
import type Receivable from '@/db/models/Receivable';
import type BillSplitParticipant from '@/db/models/BillSplitParticipant';
import { systemCategoryId } from '@/transfers/TransferService';

export function findContactMatch(vpaOrAccount: string, contacts: { id: string; vpaOrAccountRef: string; usedForMoneySent: boolean }[]): string | null {
  return contacts.find(c => c.usedForMoneySent && c.vpaOrAccountRef === vpaOrAccount)?.id ?? null;
}

// Money-sent counterparty goes to counterparty_contact_id. account_ref/account_ref_type stay untouched —
// source attribution must survive relabeling (balances filter account_ref_type='own_account').
export function buildLabelUpdate(contactId: string, categoryId: string) {
  return { categoryId, status: 'categorized' as const, confidence: 1.0, counterpartyContactId: contactId };
}

export async function labelRecipient(
  transactionId: string,
  input: { label: string; vpaOrAccountRef: string; existingContactId?: string },
  db: Database = defaultDatabase,
): Promise<void> {
  const moneySentId = await systemCategoryId('money_sent', db);
  const txn = await db.get<Transaction>('transactions').find(transactionId);
  await db.write(async () => {
    const existing = input.existingContactId ? await db.get<Contact>('contacts').find(input.existingContactId) : null;
    const contactId = existing?.id ?? (await db.get<Contact>('contacts').create(c => {
      c.label = input.label;
      c.vpaOrAccountRef = input.vpaOrAccountRef;
      c.defaultCategoryId = moneySentId; // fk, seeded from the system category
      c.usedForMoneySent = true;
      c.usedForBillSplit = false;
      c.isFamily = false;
    })).id;
    await txn.update(t => Object.assign(t, buildLabelUpdate(contactId, existing?.defaultCategoryId ?? moneySentId)));
  });
}

/** Ingest hook: debits to a labeled contact get that contact's category (Money Sent unless changed). Skips internal transfers. Never touches account_ref. */
export async function applyContactMatch(transactionId: string, db: Database = defaultDatabase): Promise<boolean> {
  const txn = await db.get<Transaction>('transactions').find(transactionId);
  if (txn.direction !== 'debit') return false;
  const internalId = await systemCategoryId('internal_transfer', db);
  if (txn.categoryId === internalId) return false;
  const contacts = await db.get<Contact>('contacts').query(Q.where('used_for_money_sent', true)).fetch();
  const id = findContactMatch(txn.merchantRaw, contacts);
  if (!id) return false;
  const moneySentId = await systemCategoryId('money_sent', db);
  await db.write(async () => { await txn.update(t => Object.assign(t, buildLabelUpdate(id, contacts.find(c => c.id === id)!.defaultCategoryId ?? moneySentId))); });
  return true;
}

export async function renameContact(id: string, label: string, db: Database = defaultDatabase): Promise<void> {
  if (!label.trim()) throw new Error('Name is required');
  const c = await db.get<Contact>('contacts').find(id);
  await db.write(async () => { await c.update(x => { x.label = label.trim(); }); });
}

/** Transactions keep their category; only the counterparty links (txns, bill-split participants) are cleared so no FK dangles. */
export async function deleteContact(id: string, db: Database = defaultDatabase): Promise<void> {
  const c = await db.get<Contact>('contacts').find(id);
  await db.write(async () => {
    const [txns, parts, recs] = await Promise.all([
      db.get<Transaction>('transactions').query(Q.where('counterparty_contact_id', id)).fetch(),
      db.get<BillSplitParticipant>('bill_split_participants').query(Q.where('linked_contact_id', id)).fetch(),
      db.get<Receivable>('receivables').query(Q.where('contact_id', id)).fetch(),
    ]);
    await db.batch(
      ...txns.map(t => t.prepareUpdate(x => { x.counterpartyContactId = null; })),
      ...parts.map(p => p.prepareUpdate(x => { x.linkedContactId = null; })),
      ...recs.map(r => r.prepareUpdate(x => { x.contactId = null; })), // person_name keeps the label
      c.prepareDestroyPermanently(),
    );
  });
}

/** Existing transactions are NOT recategorized when the default category changes. */
export async function updateContact(id: string, f: { label: string; vpaOrAccountRef: string; defaultCategoryId: string | null; usedForMoneySent: boolean; usedForBillSplit: boolean }, db: Database = defaultDatabase): Promise<void> {
  if (!f.label.trim()) throw new Error('Name is required');
  const c = await db.get<Contact>('contacts').find(id);
  await db.write(async () => { await c.update(x => { x.label = f.label.trim(); x.vpaOrAccountRef = f.vpaOrAccountRef.trim(); x.defaultCategoryId = f.defaultCategoryId; x.usedForMoneySent = f.usedForMoneySent; x.usedForBillSplit = f.usedForBillSplit; }); });
}
