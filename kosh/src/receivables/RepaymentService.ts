import { Q, type Database } from '@nozbe/watermelondb';
import { database } from '@/db';
import type Contact from '@/db/models/Contact';
import type Receivable from '@/db/models/Receivable';
import type Transaction from '@/db/models/Transaction';
import { merchantSimilarity } from '@/capture/dedup';
import { systemCategoryId } from '@/transfers/TransferService';
import { cancelFallback } from '@/notifications/FallbackNotifier';
import { outstanding, personKeyOf, summarizeByPerson, type PersonSummary } from './ReceivableService';

type Part = { id: string; amount: number };
type Credit = Pick<Transaction, 'merchantRaw' | 'counterpartyContactId'>;

/** The one person who owes the user and whose contact UPI ID or name matches who sent this money; null if nobody or several do. */
export function matchPerson(credit: Credit, rows: Receivable[], contacts: Pick<Contact, 'id' | 'vpaOrAccountRef'>[]): PersonSummary | null {
  const owed = rows.filter(r => !r.iOwe);
  const people = summarizeByPerson(owed);
  const sender = credit.merchantRaw.trim();
  if (!sender || !people.length) return null;
  const contactId = credit.counterpartyContactId ?? contacts.find(c => c.vpaOrAccountRef.toLowerCase() === sender.toLowerCase())?.id;
  const byContact = people.find(p => p.personKey === contactId);
  if (byContact) return byContact;
  const byName = people.filter(p => merchantSimilarity(p.name, sender) === 1);
  return byName.length === 1 ? byName[0] : null;
}

/**
 * The credit is someone paying the user back: it stops counting as income and pays off that person's oldest entries first.
 * Anything above what they owe is not tracked. Refuses (false) for transfers, bill splits and credits already used.
 */
export async function applyRepayment(txnId: string, personKey: string, db: Database = database): Promise<boolean> {
  const settlementId = await systemCategoryId('settlement', db);
  const done = await db.write(async () => {
    const txn = await db.get<Transaction>('transactions').find(txnId);
    if (txn.direction !== 'credit' || txn.linkedTransactionId || txn.billSplitId || txn.sourcePackage === 'bill_split' || txn.repayment) return false;
    const rows = (await db.get<Receivable>('receivables').query(Q.sortBy('created_at', Q.asc)).fetch()).filter(r => !r.iOwe);
    const keyOf = personKeyOf(rows);
    let left = txn.amount;
    const parts: Part[] = [];
    const updates = [];
    for (const r of rows.filter(x => keyOf(x) === personKey && outstanding(x) > 0)) {
      const amount = Math.min(left, outstanding(r));
      if (amount <= 0) break;
      left -= amount;
      parts.push({ id: r.id, amount });
      updates.push(r.prepareUpdate(x => { x.amountRepaid += amount; if (x.amountRepaid === x.amount) x.settledAt = new Date(); }));
    }
    if (!parts.length) return false;
    await db.batch(...updates, txn.prepareUpdate(t => {
      t.categoryId = settlementId; t.status = 'categorized'; t.isRefund = null; t.repayment = JSON.stringify(parts);
    }));
    return true;
  });
  if (done) cancelFallback(txnId).catch(e => console.error('fallback cancel failed', e));
  return done;
}

/** Takes the repayment back off the entries it paid (those still there) and files the credit as Money Received again. */
export async function undoRepayment(txnId: string, db: Database = database): Promise<void> {
  const receivedId = await systemCategoryId('money_received', db);
  await db.write(async () => {
    const txn = await db.get<Transaction>('transactions').find(txnId);
    if (!txn.repayment) return;
    const parts: Part[] = JSON.parse(txn.repayment);
    const rows = await db.get<Receivable>('receivables').query(Q.where('id', Q.oneOf(parts.map(p => p.id)))).fetch();
    await db.batch(
      ...rows.map(r => r.prepareUpdate(x => {
        x.amountRepaid = Math.max(0, x.amountRepaid - parts.find(p => p.id === r.id)!.amount);
        x.settledAt = null;
      })),
      txn.prepareUpdate(t => { t.categoryId = receivedId; t.repayment = ''; }),
    );
  });
}

/** "No, this isn't a repayment": don't suggest it again. */
export async function declineRepayment(txnId: string, db: Database = database): Promise<void> {
  const txn = await db.get<Transaction>('transactions').find(txnId);
  await db.write(() => txn.update(t => { t.repayment = ''; }));
}
