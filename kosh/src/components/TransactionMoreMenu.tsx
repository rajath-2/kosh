import { useState } from 'react';
import { Alert } from 'react-native';
import type Transaction from '@/db/models/Transaction';
import type Category from '@/db/models/Category';
import { ActionSheet, type SheetAction } from '@/components/ActionSheet';
import { NoteSheet } from '@/components/NoteSheet';
import { RecipientLabelSheet } from '@/components/RecipientLabelSheet';
import { CategoryPickerSheet } from '@/components/CategoryPickerSheet';
import { EditTransactionSheet } from '@/components/EditTransactionSheet';
import { splitOf, undoSplit } from '@/billsplit/BillSplitService';
import { captureService } from '@/capture/CaptureService';
import { formatINR } from '@/format/currency';
import { useReceivables } from '@/hooks/useReceivables';
import { applyRepayment, undoRepayment } from '@/receivables/RepaymentService';
import { summarizeByPerson } from '@/receivables/ReceivableService';
import { deleteTransaction, editRefusal, setMerchantName } from '@/transactions/TransactionService';
import { merchantName } from '@/format/merchantName';
import { unmarkTransfer } from '@/transfers/TransferService';

export const MORE_HINT = 'Long press for more: edit, note, delete';

/**
 * A transaction's More menu (edit, note, refund, repayment, undo split, delete and so on) with the sheets it opens.
 * Shared by Home and History: call `open(txn)` from a long press or the swipe More button, render `sheets` once.
 */
export function useTransactionMore(categories: Record<string, Category>) {
  const [more, setMore] = useState<{ title: string; actions: SheetAction[] } | null>(null);
  const [noteTxn, setNoteTxn] = useState<Transaction | null>(null);
  const [labelTxn, setLabelTxn] = useState<Transaction | null>(null);
  const [nameTxn, setNameTxn] = useState<Transaction | null>(null);
  const [editTxn, setEditTxn] = useState<Transaction | null>(null);
  const [refundId, setRefundId] = useState<string | null>(null);
  const [payers, setPayers] = useState<SheetAction[] | null>(null);
  const owed = useReceivables() ?? [];
  const attempt = (what: string, run: Promise<unknown>) => { run.catch(e => { console.error(`${what} failed`, e); Alert.alert('Something went wrong', 'Please try again.'); }); };

  const confirmUndoSplit = (t: Transaction) => attempt('undo split', splitOf(t).then(bill => {
    if (!bill) { Alert.alert("Can't undo", 'This split could not be found.'); return; }
    Alert.alert('Undo this bill split?', 'The bill, your share and what people owe for it are removed. A payment it replaced counts in full again.', [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Undo split', style: 'destructive', onPress: () => attempt('undo split', undoSplit(bill.id)) },
    ]);
  }));
  const confirmSplitMerged = (t: Transaction) => {
    const [a, b] = (JSON.parse(t.mergedGuess!) as { names: string[] }).names.map(n => merchantName(n, t.direction));
    Alert.alert('Split into two payments?', `Kosh got two alerts for ${formatINR(t.amount)} close together, "${a}" and "${b}", and counted them as one payment.`, [
      { text: 'Keep as one', style: 'cancel' },
      { text: 'Split', onPress: () => attempt('split payments', captureService.splitMerged(t.id)) },
    ]);
  };
  const pickPayer = (t: Transaction) => setPayers(summarizeByPerson(owed.filter(r => !r.iOwe)).map(p => ({
    label: `${p.name} · owes ${formatINR(p.outstanding).replace(/\.00$/, '')}`, icon: 'person' as const, onPress: () => attempt('repayment', applyRepayment(t.id, p.personKey)),
  })));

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
    const isSplit = !!t.billSplitId || t.sourcePackage === 'bill_split';
    const editable = !t.isUnparsed && !editRefusal(t);
    const credit = editable && t.direction === 'credit' && !isTransfer;
    const received = Object.values(categories).find(k => k.systemKey === 'money_received');
    setMore({ title: name, actions: [
      ...(editable ? [{ label: 'Edit', icon: 'edit' as const, onPress: () => setEditTxn(t) }] : []),
      { label: t.note ? 'Edit note' : 'Add note', icon: 'edit-note', onPress: () => setNoteTxn(t) },
      // The capture named nobody (some UPI credit SMS); unparsed rows get a name from the fill sheet instead.
      ...(!t.merchantRaw.trim() && !t.isUnparsed ? [{ label: t.direction === 'credit' ? 'Name sender' : 'Name recipient', icon: 'badge' as const, onPress: () => setNameTxn(t) }] : []),
      ...(canLabel ? [{ label: 'Label recipient', icon: 'person-add-alt' as const, onPress: () => setLabelTxn(t) }] : []),
      ...(isTransfer
        ? [{ label: 'Not a transfer', icon: 'call-split' as const, onPress: () => { unmarkTransfer(t.id).catch(e => console.error('unmark transfer failed', e)); } }] : []),
      ...(t.mergedGuess && editable ? [{ label: 'These were two payments', icon: 'call-split' as const, onPress: () => confirmSplitMerged(t) }] : []),
      ...(credit && !t.isRefund ? [{ label: "It's a refund", icon: 'undo' as const, onPress: () => setRefundId(t.id) }] : []),
      ...(credit && t.isRefund && received ? [{ label: 'Not a refund', icon: 'undo' as const, onPress: () => attempt('unmark refund', captureService.applyCategory(t.id, received.id, 'app')) }] : []),
      ...(credit && owed.some(r => !r.iOwe && !r.settledAt) ? [{ label: "It's a repayment", icon: 'handshake' as const, onPress: () => pickPayer(t) }] : []),
      ...(t.repayment ? [{ label: 'Undo repayment', icon: 'undo' as const, onPress: () => attempt('undo repayment', undoRepayment(t.id)) }] : []),
      ...(isSplit ? [{ label: 'Undo bill split', icon: 'undo' as const, onPress: () => confirmUndoSplit(t) }] : []),
      { label: 'Delete', icon: 'delete-outline', destructive: true, onPress: remove },
    ] });
  };

  const sheets = (
    <>
      <ActionSheet title={more?.title} actions={more?.actions ?? null} onClose={() => setMore(null)} />
      <ActionSheet title="Who paid you back?" actions={payers} onClose={() => setPayers(null)} />
      <EditTransactionSheet txn={editTxn} onClose={() => setEditTxn(null)} />
      <CategoryPickerSheet refund txnId={refundId} usage={{}} onClose={() => setRefundId(null)} />
      <NoteSheet txnId={noteTxn?.id ?? null} initial={noteTxn?.note ?? ''} onClose={() => setNoteTxn(null)} />
      <NoteSheet txnId={nameTxn?.id ?? null} initial="" onClose={() => setNameTxn(null)}
        title={nameTxn?.direction === 'credit' ? 'Who sent this?' : 'Who was this paid to?'} label="Name" onSave={setMerchantName} />
      <RecipientLabelSheet txnId={labelTxn?.id ?? null} merchantRaw={labelTxn?.merchantRaw ?? ''} onClose={() => setLabelTxn(null)} />
    </>
  );
  return { open, sheets };
}
