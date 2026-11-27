import { ParsedCapture } from '../types';

const paise = (amt: string) => Math.round(parseFloat(amt.replace(/,/g, '')) * 100);

// Formats seen in real bank SMS (values anonymised):
// "Dear BOB UPI User: Your account is credited with INR 6000.00 on 2026-08-02 08:22:01 PM by UPI Ref No 100000000002; AvlBal: Rs1234.56 - BOB"
// "Dear BOB UPI User, your account is credited INR 60.00 on Date 2026-08-02 08:22:01 PM by UPI Ref No 100000000002 - BOB"
// "Dear BOB UPI User: Your account is credited with 60.00 on 2026-08-02 08:22:01 PM by UPI Ref No 100000000002 AvlBal:Rs 70.57 - BOB"
// Time captured — Task 13's 5-min pair window needs it (date-only timestamps would collapse same-day pairs).
const UPI_CREDIT = /credited (?:with )?(?:INR )?([\d,]+\.\d{2}) on (?:Date )?(\d{4})-(\d{2})-(\d{2}) (\d{2}):(\d{2}):(\d{2}) (AM|PM).*?by UPI Ref No (\d+)/;
// "Rs.500 Credited to A/c ...1234 thru UPI/100000000002 by someone_okhdf. Total Bal:Rs.900.00CR. Avlbl Amt:Rs.900.00(26-11-2026 14:05:09) - Bank of Baroda"
const TXN_CREDIT = /^Rs\.([\d,]+(?:\.\d{1,2})?) Credited to A\/c \.+\d+ thru (?:UPI\/(\d+)|NEFT UTR \w+) by (.+?)\. Total Bal.*?\((\d{2})-(\d{2})-(\d{4}) (\d{2}):(\d{2}):(\d{2})\)/;
// "Rs.40.52 Dr. from A/C XXXXXX1234 and Cr. to zomato@hdfcbank. Ref:100000000002. AvlBal:Rs9.09(2026:11:25 04:49:40). Not you?..."
// "Rs 50.00 debited from A/C XXXXXX1234 and credited to q123@ybl UPI Ref:100000000002. Not you? ..."
// "Rs.50.00 debited from A/C XXXXXX1234 and trf to shop@okaxis. Ref:100000000002. Avl Bal:..."
// No date in these: timestamp NaN, parseForSource substitutes the receive time.
const DEBIT = /^Rs\.? ?([\d,]+(?:\.\d{1,2})?) (?:debited|Dr\.) from A\/C X*\d+ and (?:credited to|trf to|Cr\. to) ([\w.\-]+@[\w]+)\.? (?:UPI )?Ref:(\d+)/;
// "Rs.50 transferred from A/c ...1234 to:UPI/100000000002. Total Bal:Rs.9.46CR. Avlbl Amt:Rs.9.46(23-11-2026 04:08:02) - Bank of Baroda" (also "to:APY PREMIUM DUE .")
const TXN_DEBIT = /^Rs\.([\d,]+(?:\.\d{1,2})?) transferred from A\/c \.+\d+ to:(?:UPI\/(\d+)|(.+?))\s*\. Total Bal.*?\((\d{2})-(\d{2})-(\d{4}) (\d{2}):(\d{2}):(\d{2})\)/;

export function parseBankOfBaroda(text: string): ParsedCapture | null {
  let m = UPI_CREDIT.exec(text);
  if (m) {
    let hh = Number(m[5]);
    if (m[8] === 'PM' && hh !== 12) hh += 12;
    if (m[8] === 'AM' && hh === 12) hh = 0;
    return {
      amount: paise(m[1]),
      direction: 'credit',
      merchantRaw: '',      // BOB UPI credit SMS carries no sender identity — pair matching is load-bearing here
      upiRefNo: m[9],
      timestamp: new Date(Number(m[2]), Number(m[3]) - 1, Number(m[4]), hh, Number(m[6]), Number(m[7])).getTime(),
    };
  }
  if ((m = TXN_CREDIT.exec(text))) {
    return {
      amount: paise(m[1]),
      direction: 'credit',
      merchantRaw: m[3].trim(),
      upiRefNo: m[2],         // undefined for NEFT
      timestamp: new Date(Number(m[6]), Number(m[5]) - 1, Number(m[4]), Number(m[7]), Number(m[8]), Number(m[9])).getTime(),
    };
  }
  if ((m = TXN_DEBIT.exec(text))) {
    return {
      amount: paise(m[1]),
      direction: 'debit',
      merchantRaw: m[3]?.trim() ?? '', // UPI debits name no recipient here; the BOBSMS twin (same ref) dedups into this row
      upiRefNo: m[2],
      timestamp: new Date(Number(m[6]), Number(m[5]) - 1, Number(m[4]), Number(m[7]), Number(m[8]), Number(m[9])).getTime(),
    };
  }
  if ((m = DEBIT.exec(text))) {
    return { amount: paise(m[1]), direction: 'debit', merchantRaw: m[2], upiRefNo: m[3], timestamp: NaN };
  }
  return null;
}
