/** Some bank SMS (some UPI credit alerts) never name the other side: show what kind of payment it was instead of a blank. */
export const merchantName = (merchantRaw: string, direction: 'debit' | 'credit') =>
  merchantRaw === '[unparsed]' ? 'Message to fill in' : merchantRaw.trim() || (direction === 'credit' ? 'UPI credit' : 'UPI payment');
