import { Q } from '@nozbe/watermelondb';
import type { Database } from '@nozbe/watermelondb';
import { database as defaultDatabase } from '@/db';
import OwnAccount from '@/db/models/OwnAccount';
import Transaction from '@/db/models/Transaction';
import { computeBalance } from '@/accounts/BalanceService';
import { createManualEntry } from '@/manual/ManualEntryService';
import type Category from '@/db/models/Category';
import { CaptureChannel } from '@/capture/types';

// account_ref/account_ref_type ALWAYS = source attribution:
// which REGISTERED account the event happened ON, via the capture channel.
export function attributeSource(accounts: { id: string; linkedSourceSmsSender: string | null; linkedSourceNotificationPackage: string | null }[], capture: { channel: CaptureChannel; source: string }): string | null {
  const account = accounts.find(a => {
    if (capture.channel === 'sms') return !!a.linkedSourceSmsSender && capture.source.includes(a.linkedSourceSmsSender);
    if (capture.channel === 'notification') return a.linkedSourceNotificationPackage === capture.source;
    return false;
  });
  return account?.id ?? null;
}

/** Non-writing: the own account a (channel, source) maps to, or null. */
export async function accountForSource(channel: CaptureChannel, source: string, db: Database = defaultDatabase): Promise<string | null> {
  const accounts = await db.get<OwnAccount>('own_accounts').query().fetch();
  return attributeSource(accounts.map(a => ({
    id: a.id,
    linkedSourceSmsSender: a.linkedSourceSmsSender ?? null,
    linkedSourceNotificationPackage: a.linkedSourceNotificationPackage ?? null,
  })), { channel, source });
}

export async function attributeIngestedTransaction(transactionId: string, channel: CaptureChannel, source: string, db: Database = defaultDatabase): Promise<void> {
  const accountId = await accountForSource(channel, source, db);
  if (!accountId) return;
  const txn = await db.get<Transaction>('transactions').find(transactionId);
  await db.write(async () => {
    await txn.update(t => {
      t.accountRef = accountId;
      t.accountRefType = 'own_account';
    });
  });
}

// openingBalance is integer paise; current_balance is derived (BalanceService.recomputeForAccounts).
export async function createOwnAccount(input: {
  label: string; accountTail?: string; upiVpa?: string; type: 'bank' | 'wallet';
  openingBalance?: number; linkedSourceSmsSender?: string; linkedSourceNotificationPackage?: string;
}, db: Database = defaultDatabase): Promise<OwnAccount> {
  const coll = db.get<OwnAccount>('own_accounts');
  return db.write(async () => {
    // Idempotent: a retry after a partial failure must not duplicate the account.
    if (input.accountTail) {
      const dup = (await coll.query().fetch()).find(a => a.label === input.label && a.accountTail === input.accountTail);
      if (dup) return dup;
    }
    return coll.create(a => {
    a.label = input.label;
    a.accountTail = input.accountTail ?? null;
    a.upiVpa = input.upiVpa ?? null;
    a.type = input.type;
    a.openingBalance = input.openingBalance ?? null;
    a.currentBalance = input.openingBalance ?? null;
    a.balanceUpdatedAt = input.openingBalance !== undefined ? new Date() : null;
    a.linkedSourceSmsSender = input.linkedSourceSmsSender ?? null;
    a.linkedSourceNotificationPackage = input.linkedSourceNotificationPackage ?? null;
    });
  });
}

/** Refuses (returns false) when transactions or bill splits reference the account, so no FK dangles. */
export async function deleteOwnAccount(id: string, db: Database = defaultDatabase): Promise<boolean> {
  const acc = await db.get<OwnAccount>('own_accounts').find(id);
  return db.write(async () => {
    const [txns, splits] = await Promise.all([
      db.get<Transaction>('transactions').query(Q.where('account_ref', id), Q.where('account_ref_type', 'own_account')).fetchCount(),
      db.get('bill_splits').query(Q.where('paid_by', id), Q.where('paid_by_type', 'own_account')).fetchCount(),
    ]);
    if (txns + splits > 0) return false;
    await acc.destroyPermanently();
    return true;
  });
}

/**
 * Sets what the account holds now (e.g. after a missed transaction) by adding a "Balance adjustment" entry dated now
 * under Other for the gap, so past months' balances and trends are untouched.
 */
export async function setCurrentBalance(id: string, paise: number, db: Database = defaultDatabase): Promise<void> {
  const acc = await db.get<OwnAccount>('own_accounts').find(id);
  const rows = await db.get<Transaction>('transactions').query(Q.where('account_ref', id), Q.where('account_ref_type', 'own_account')).fetch();
  const gap = paise - computeBalance(rows, acc.openingBalance ?? 0);
  if (gap === 0) return;
  const cats = await db.get<Category>('categories').query().fetch();
  // "Other" is a user category that can be renamed or deleted; fall back to Uncategorized.
  const cat = cats.find(c => !c.systemKey && c.name.toLowerCase() === 'other') ?? cats.find(c => c.systemKey === 'uncategorized')!;
  await createManualEntry({
    uiDirection: gap < 0 ? 'expense' : 'income', amountPaise: Math.abs(gap), merchant: 'Balance adjustment',
    categoryId: cat.id, accountId: id, counterpartyAccountId: null, date: new Date(),
  }, db);
}
