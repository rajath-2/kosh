import { computeBalance, recomputeForAccounts, recomputeAll } from '../BalanceService';
import { createOwnAccount } from '../OwnAccountService';
import { createManualEntry } from '@/manual/ManualEntryService';
import { makeTestDb } from '@/test/db';
import type OwnAccount from '@/db/models/OwnAccount';

test('balance = opening + credits - debits', () => {
  const txns = [{ direction: 'credit', amount: 1000000 }, { direction: 'debit', amount: 45000 }, { direction: 'debit', amount: 32000 }];
  expect(computeBalance(txns as any)).toBe(923000);
  expect(computeBalance(txns as any, 100)).toBe(923100);
});

test('recompute uses opening balance, counts transfers on both accounts, ignores other accounts', async () => {
  const db = await makeTestDb();
  const a = await createOwnAccount({ label: 'A', accountTail: '1111', type: 'bank', openingBalance: 100000 }, db);
  const b = await createOwnAccount({ label: 'B', accountTail: '2222', type: 'bank' }, db);
  expect(a.currentBalance).toBe(100000);
  const base = { merchant: 'x', categoryId: 'c', date: new Date(), counterpartyAccountId: null };
  await createManualEntry({ ...base, uiDirection: 'expense', amountPaise: 30000, accountId: a.id }, db);
  await createManualEntry({ ...base, uiDirection: 'transfer', amountPaise: 20000, accountId: a.id, counterpartyAccountId: b.id }, db);
  await recomputeForAccounts([a.id, b.id, null], db);
  const get = async (id: string) => (await db.get<OwnAccount>('own_accounts').find(id)).currentBalance;
  expect(await get(a.id)).toBe(50000);
  expect(await get(b.id)).toBe(20000);
  await recomputeAll(db); // idempotent
  expect(await get(a.id)).toBe(50000);
});

test("month balance: end-of-month total and highest running total inside the month (start-of-month balance counts)", () => {
  const { monthBalance } = require('../BalanceService');
  const monthPeakBalance = (txns: any[], opening: number, start: number) => monthBalance(txns, opening, start).peak;
  const nov1 = new Date(2026, 10, 1).getTime(), day = 864e5;
  const t = (d: number, dir: 'credit' | 'debit', amt: number) => ({ occurredAt: nov1 + d * day, direction: dir, amount: amt });
  const txns = [t(-5, 'credit', 5000), t(2, 'credit', 20000), t(3, 'debit', 15000), t(4, 'debit', 1000)];
  // opening 10000 → Oct: 15000 at month start → 35000 peak on Nov 3 → 20000 → 19000 now
  expect(monthPeakBalance(txns, 10000, nov1)).toBe(35000);
  // only spending this month: the peak is the balance the month started with
  expect(monthPeakBalance([t(-1, 'credit', 100), t(1, 'debit', 50)], 0, nov1)).toBe(100);
  expect(monthPeakBalance([], 7000, nov1)).toBe(7000);
  // a past month (Oct) ignores everything after it: balance and peak are as of Oct 31
  const oct1 = new Date(2026, 9, 1).getTime();
  expect(monthBalance(txns, 10000, oct1, nov1 - 1)).toEqual({ balance: 15000, peak: 15000 });
  expect(monthBalance(txns, 10000, nov1)).toEqual({ balance: 19000, peak: 35000 });
  // a transfer whose credit leg lands before its debit leg doesn't raise the peak
  const tr = (d: number, dir: 'credit' | 'debit', amt: number) => ({ ...t(d, dir, amt), transfer: true });
  expect(monthBalance([tr(1, 'credit', 8000), tr(1.1, 'debit', 8000)], 10000, nov1)).toEqual({ balance: 10000, peak: 10000 });
});
