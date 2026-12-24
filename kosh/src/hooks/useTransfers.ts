import { useEffect, useState } from 'react';
import type { Database } from '@nozbe/watermelondb';
import { observeCategories, observeTransfers } from './transactionQueries';
import { useDatabase } from '@/db/provider';
import type Transaction from '@/db/models/Transaction';
import type Contact from '@/db/models/Contact';
import type { TransferTxn } from '@/format/transferItems';

/** Transfer/money_sent/incoming rows as plain data (category resolved via id map; relations are async) plus contactId -> label. */
export function useTransfers(db?: Database) {
  const ctxDb = useDatabase();
  const database = db ?? ctxDb;
  const [rows, setRows] = useState<TransferTxn[]>([]);
  const [contacts, setContacts] = useState<Record<string, string>>({});

  useEffect(() => {
    let keys: Record<string, string | null> = {};
    let txns: Transaction[] = [];
    const emit = () => setRows(txns.map(t => ({
      id: t.id, amount: t.amount, direction: t.direction, occurredAt: t.occurredAt,
      categoryKey: t.repayment ? 'money_received' : keys[t.categoryId] ?? null, // a repayment is filed as settlement but is real money in
      linkedId: t.linkedTransactionId, accountRef: t.accountRef,
      contactId: t.counterpartyContactId, merchantRaw: t.merchantRaw,
    })));
    const subs = [
      observeCategories(database).subscribe(cs => { keys = Object.fromEntries(cs.map(c => [c.id, c.systemKey])); emit(); }),
      observeTransfers(database).subscribe(ts => { txns = ts; emit(); }),
      database.get<Contact>('contacts').query().observeWithColumns(['label'])
        .subscribe(cs => setContacts(Object.fromEntries(cs.map(c => [c.id, c.label])))),
    ];
    return () => subs.forEach(s => s.unsubscribe());
  }, [database]);

  return { rows, contacts };
}
