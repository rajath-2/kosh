import { useState } from 'react';
import { Alert } from 'react-native';
import type Transaction from '@/db/models/Transaction';
import type Category from '@/db/models/Category';
import { ActionSheet, type SheetAction } from '@/components/ActionSheet';
import { NoteSheet } from '@/components/NoteSheet';
import { RecipientLabelSheet } from '@/components/RecipientLabelSheet';
import { deleteTransaction, setMerchantName } from '@/transactions/TransactionService';
import { merchantName } from '@/format/merchantName';
import { unmarkTransfer } from '@/transfers/TransferService';

export const MORE_HINT = 'Long press for more: note, delete';

/**
 * A transaction's More menu (note, name sender, label recipient, not a transfer, delete) with the sheets it opens.
 * Shared by Home and History: call `open(txn)` from a long press or the swipe More button, render `sheets` once.
 */
export function useTransactionMore(categories: Record<string, Category>) {
  const [more, setMore] = useState<{ title: string; actions: SheetAction[] } | null>(null);
  const [noteTxn, setNoteTxn] = useState<Transaction | null>(null);
  const [labelTxn, setLabelTxn] = useState<Transaction | null>(null);
  const [nameTxn, setNameTxn] = useState<Transaction | null>(null);

  const open = (t: Transaction) => {
    const isTransfer = categories[t.categoryId]?.systemKey === 'internal_transfer';
    // A categorized, unlinked debit can be labeled as money sent to a person.
    const canLabel = t.direction === 'debit' && !t.linkedTransactionId && !t.isUnparsed && t.status === 'categorized';
    const name = merchantName(t.merchantRaw, t.direction);
    const remove = () => Alert.alert('Delete transaction?', `${name} will be removed. This can't be undone.`, [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Delete', style: 'destructive', onPress: () => {
        deleteTransaction(t.id)
          .then(refusal => { if (refusal) Alert.alert("Can't delete", refusal); })
          .catch(e => console.error('delete transaction failed', e));
      } },
    ]);
    setMore({ title: name, actions: [
      { label: t.note ? 'Edit note' : 'Add note', icon: 'edit-note', onPress: () => setNoteTxn(t) },
      // The capture named nobody (some UPI credit SMS); unparsed rows get a name from the fill sheet instead.
      ...(!t.merchantRaw.trim() && !t.isUnparsed ? [{ label: t.direction === 'credit' ? 'Name sender' : 'Name recipient', icon: 'badge' as const, onPress: () => setNameTxn(t) }] : []),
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
      <NoteSheet txnId={nameTxn?.id ?? null} initial="" onClose={() => setNameTxn(null)}
        title={nameTxn?.direction === 'credit' ? 'Who sent this?' : 'Who was this paid to?'} label="Name" onSave={setMerchantName} />
      <RecipientLabelSheet txnId={labelTxn?.id ?? null} merchantRaw={labelTxn?.merchantRaw ?? ''} onClose={() => setLabelTxn(null)} />
    </>
  );
  return { open, sheets };
}
