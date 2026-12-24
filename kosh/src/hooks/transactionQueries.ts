import { Q } from '@nozbe/watermelondb';
import type { Database } from '@nozbe/watermelondb';
import type Transaction from '@/db/models/Transaction';
import type Category from '@/db/models/Category';

// observeWithColumns so in-place edits of rendered columns re-emit (plain observe() only fires on set changes).
const TXN_COLS = ['category_id', 'amount', 'merchant_raw', 'direction', 'occurred_at', 'status', 'note', 'is_refund', 'repayment', 'merged_guess', 'account_ref'];
const CAT_COLS = ['name', 'system_key', 'icon'];

export function observeTransactions(db: Database, status: 'needs_review' | 'categorized') {
  return db.collections.get<Transaction>('transactions')
    .query(Q.where('status', status), Q.sortBy('occurred_at', Q.desc))
    .observeWithColumns(TXN_COLS);
}

export function observeCategories(db: Database) {
  return db.collections.get<Category>('categories').query().observeWithColumns(CAT_COLS);
}

const TRANSFER_COLS = [...TXN_COLS, 'linked_transaction_id', 'counterparty_contact_id'];

export function observeTransfers(db: Database) {
  return db.collections.get<Transaction>('transactions')
    .query(
      Q.experimentalJoinTables(['categories']),
      Q.or(Q.where('direction', 'credit'), Q.on('categories', 'system_key', Q.oneOf(['internal_transfer', 'money_sent']))),
      Q.sortBy('occurred_at', Q.desc),
    )
    .observeWithColumns(TRANSFER_COLS);
}

// Unthrottled: WatermelonDB's throttled count keeps only the first change in a 250ms burst, so a row categorized
// right after capture (transfer pairing) left the Home badge stuck until restart.
export function observeNeedsReviewCount(db: Database) {
  return db.collections.get<Transaction>('transactions').query(Q.where('status', 'needs_review')).observeCount(false);
}
