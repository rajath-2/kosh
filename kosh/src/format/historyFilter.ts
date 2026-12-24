import type Transaction from '@/db/models/Transaction';
import { merchantName } from './merchantName';

/** Free-text match on payee, note, category, UPI ref or amount ("250" or "1,250.50"); every word typed must match something. */
export function matchesSearch(t: Pick<Transaction, 'merchantRaw' | 'direction' | 'note' | 'amount' | 'upiRefNo'>, query: string, categoryName = ''): boolean {
  const words = query.toLowerCase().replace(/₹/g, '').split(/\s+/).filter(Boolean);
  if (!words.length) return true;
  const text = [merchantName(t.merchantRaw, t.direction), t.merchantRaw, t.note ?? '', categoryName].join(' ').toLowerCase();
  const rupees = (t.amount / 100).toFixed(2);
  return words.every(w => {
    const n = w.replace(/,/g, '');
    return text.includes(w) || (/^\d+(\.\d{1,2})?$/.test(n) && (rupees === Number(n).toFixed(2) || (!n.includes('.') && rupees.split('.')[0] === n) || t.upiRefNo === n));
  });
}
