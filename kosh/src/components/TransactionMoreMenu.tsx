import { useState } from 'react';
import { Alert } from 'react-native';
import type Transaction from '@/db/models/Transaction';
import type Category from '@/db/models/Category';
import { ActionSheet, type SheetAction } from '@/components/ActionSheet';
import { NoteSheet } from '@/components/NoteSheet';
import { RecipientLabelSheet } from '@/components/RecipientLabelSheet';
import { deleteTransaction } from '@/transactions/TransactionService';
import { unmarkTransfer } from '@/transfers/TransferService';

export const MORE_HINT = 'Long press for more: note, delete';

/**
 * A transaction's More menu (note, label recipient, not a transfer, delete) with the sheets it opens.
 * Shared by Home and History: call `open(txn)` from a long press or the swipe More button, render `sheets` once.
 */
export function useTransactionMore(categories: Record<string, Category>) {
  const [more, setMore] = useState<{ title: string; actions: SheetAction[] } | null>(null);
  const [noteTxn, setNoteTxn] = useState<Transaction | null>(null);
  const [labelTxn, setLabelTxn] = useState<Transaction | null>(null);

  const open = (t: Transaction) => {
    const isTransfer = categories[t.categoryId]?.systemKey === 'internal_transfer';
    // A categorized, unlinked debit can be labeled as money sent to a person.
    const canLabel = t.direction === 'debit' && !t.linkedTransactionId && !t.isUnparsed && t.status === 'categorized';
    const remove = () => Alert.alert('Delete transaction?', `${t.merchantRaw} will be removed. This can't be undone.`, [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Delete', style: 'destructive', onPress: () => {
        deleteTransaction(t.id)
          .then(refusal => { if (refusal) Alert.alert("Can't delete", refusal); })
          .catch(e => console.error('delete transaction failed', e));
      } },
    ]);
    setMore({ title: t.merchantRaw, actions: [
      { label: t.note ? 'Edit note' : 'Add note', icon: 'edit-note', onPress: () => setNoteTxn(t) },
      ...(canLabel ? [{ label: 'Label recipient', icon: 'person-add-alt' as const, onPress: () => setLabelTxn(t) }] : []),
      ...(isTransfer
        ? [{ label: 'Not a transfer', icon: 'call-split' as const, onPress: () => { unmarkTransfer(t.id).catch(e => console.error('unmark transfer failed', e)); } }] : []),
      { label: 'Delete', icon: 'delete-outline', destructive: true, onPress: remove },
    ] });
  };

  const sheets = (
    <>
      <ActionSheet title={more?.title} actions={more?.actions ?? null} onClose={() => setMore(null)} />
      <NoteSheet txnId={noteTxn?.id ?? null} initial={noteTxn?.note ?? ''} onClose={() => setNoteTxn(null)} />
      <RecipientLabelSheet txnId={labelTxn?.id ?? null} merchantRaw={labelTxn?.merchantRaw ?? ''} onClose={() => setLabelTxn(null)} />
    </>
  );
  return { open, sheets };
}
