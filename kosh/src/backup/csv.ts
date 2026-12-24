import type { Database } from '@nozbe/watermelondb';
import { Q } from '@nozbe/watermelondb';
import type Transaction from '@/db/models/Transaction';
import type Category from '@/db/models/Category';
import type OwnAccount from '@/db/models/OwnAccount';

const two = (n: number) => String(n).padStart(2, '0');
// Payee names come from messages other people can influence: a leading = + - @ would run as a formula in a spreadsheet.
const cell = (v: string) => { const s = /^[=+\-@\t\r]/.test(v) ? `'${v}` : v; return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };

/** Every transaction, newest first, as CSV a spreadsheet opens directly. Amounts are in rupees; money out is negative. */
export async function transactionsCsv(db: Database): Promise<string> {
  const [txns, cats, accounts] = await Promise.all([
    db.get<Transaction>('transactions').query(Q.sortBy('occurred_at', Q.desc)).fetch(),
    db.get<Category>('categories').query().fetch(), db.get<OwnAccount>('own_accounts').query().fetch(),
  ]);
  const cat = new Map(cats.map(c => [c.id, c.name])), acc = new Map(accounts.map(a => [a.id, a.label]));
  const lines = txns.map(t => {
    const d = t.occurredAt;
    return [
      `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())}`, `${two(d.getHours())}:${two(d.getMinutes())}`,
      cell(t.merchantRaw), `${t.direction === 'debit' ? '-' : ''}${(t.amount / 100).toFixed(2)}`,
      cell(t.status === 'needs_review' ? 'Needs review' : cat.get(t.categoryId) ?? ''), cell(acc.get(t.accountRef ?? '') ?? ''),
      cell(t.note ?? ''), cell(t.upiRefNo ?? ''),
    ].join(',');
  });
  return ['Date,Time,Payee,Amount,Category,Account,Note,UPI ref', ...lines].join('\r\n') + '\r\n';
}
