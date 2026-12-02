import { buildTransferItems, TransferTxn } from '../transferItems';

const t = (o: Partial<TransferTxn> & { id: string }): TransferTxn => ({
  amount: 1000, direction: 'debit', occurredAt: new Date(2026, 0, 1), categoryKey: 'internal_transfer',
  linkedId: null, accountRef: null, contactId: null, merchantRaw: 'x', ...o,
});
const debit = t({ id: 'd', direction: 'debit', linkedId: 'c', accountRef: 'A', occurredAt: new Date(2026, 0, 2) });
const credit = t({ id: 'c', direction: 'credit', linkedId: 'd', accountRef: 'B', occurredAt: new Date(2026, 0, 2) });

describe('buildTransferItems', () => {
  it.each([[[debit, credit]], [[credit, debit]]])('collapses a pair in either order', rows => {
    const items = buildTransferItems(rows);
    expect(items).toHaveLength(1);
    expect(items[0]).toMatchObject({ kind: 'internal', fromRef: 'A', toRef: 'B' });
  });
  it.each([[true], [false]])('pair uses debit id and earlier timestamp regardless of order (debitFirst=%s)', debitFirst => {
    const d = { ...debit, occurredAt: new Date(2026, 0, 2, 10) };
    const c = { ...credit, occurredAt: new Date(2026, 0, 2, 9) };
    const items = buildTransferItems(debitFirst ? [d, c] : [c, d]);
    expect(items[0]).toMatchObject({ id: 'd', occurredAt: c.occurredAt });
  });
  it('does not collapse a same-direction reciprocal link', () => {
    const a = t({ id: 'a', direction: 'debit', linkedId: 'b', accountRef: 'A' });
    const b = t({ id: 'b', direction: 'debit', linkedId: 'a', accountRef: 'B' });
    expect(buildTransferItems([a, b])).toHaveLength(2);
  });
  it('keeps an unlinked debit/credit as one row with unknown other side', () => {
    expect(buildTransferItems([t({ id: 'u', accountRef: 'A' })])[0]).toMatchObject({ fromRef: 'A', toRef: null });
    expect(buildTransferItems([t({ id: 'u', direction: 'credit', accountRef: 'B' })])[0]).toMatchObject({ fromRef: null, toRef: 'B' });
  });
  it('treats a link to a missing row as unpaired', () => {
    expect(buildTransferItems([debit])).toHaveLength(1);
  });
  it('maps money_sent rows with contact', () => {
    const s = t({ id: 's', categoryKey: 'money_sent', contactId: 'k', merchantRaw: 'bob@upi' });
    expect(buildTransferItems([s])[0]).toMatchObject({ kind: 'sent', contactId: 'k' });
  });
  it('maps other incoming money to received, but not bill-split settlements', () => {
    const r = t({ id: 'r', direction: 'credit', categoryKey: 'food', merchantRaw: 'alice@upi' });
    const u = t({ id: 'u', direction: 'credit', categoryKey: 'uncategorized' });
    const st = t({ id: 'st', direction: 'credit', categoryKey: 'settlement' });
    const spend = t({ id: 'x', direction: 'debit', categoryKey: 'food' });
    expect(buildTransferItems([r, u, st, spend], 'received').map(i => i.id).sort()).toEqual(['r', 'u']);
    expect(buildTransferItems([r])[0]).toMatchObject({ kind: 'received', merchantRaw: 'alice@upi' });
  });
  it('filters and sorts newest first', () => {
    const s = t({ id: 's', categoryKey: 'money_sent', occurredAt: new Date(2026, 0, 5) });
    const rows = [debit, credit, s];
    expect(buildTransferItems(rows).map(i => i.id)).toEqual(['s', 'd']);
    expect(buildTransferItems(rows, 'internal').map(i => i.kind)).toEqual(['internal']);
    expect(buildTransferItems(rows, 'sent').map(i => i.kind)).toEqual(['sent']);
  });
});
