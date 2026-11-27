import { ParsedCapture } from '../types';

const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
const AMT = String.raw`Rs\.? ?([\d,]+(?:\.\d{1,2})?)`;
// 23-07-26, 26/11/2026, 05-Sep-26 (Kotak SMS carry a date, no time)
const DATE = String.raw`(\d{2})[-/](\d{2}|[A-Za-z]{3})[-/](\d{2,4})`;

const paise = (amt: string) => Math.round(parseFloat(amt.replace(/,/g, '')) * 100);
const clean = (s: string) => s.replace(/\s+/g, ' ').trim();
function date(dd: string, mm: string, yy: string): number {
  const month = /\d/.test(mm) ? Number(mm) - 1 : MONTHS.indexOf(mm.toLowerCase());
  return new Date(yy.length === 2 ? 2000 + Number(yy) : Number(yy), month, Number(dd)).getTime();
}

// Formats seen in real bank SMS (values anonymised):
// "Received Rs.800.00 in your Kotak Bank AC X4321 from friend-1@ybl on 23-07-26.UPI Ref:100000000001."
// "Received Rs.800.00 in your Kotak Bank AC 4321 from S RAO on 27-11-26.UPI Ref:100000000001"
const CREDIT = new RegExp(String.raw`^Received ${AMT} in your Kotak Bank AC X?(\d+) from (.+?) on ${DATE}\.? ?UPI Ref:? ?(\d+)`);
// "Received Rs.93.00 from P SINGH in your Kotak811 a/c XX4321 on 15-Nov-26. UPI ref no. 100000000001. View balance..."
const CREDIT_811 = new RegExp(String.raw`^Received ${AMT} from (.+?) in your Kotak\w* a/c X*(\d+) on ${DATE}\.? ?UPI ref no\.? ?(\d+)`, 'i');
// "Sent Rs.120.00 from XXXXXX4321 to A KUMAR on 26/11/2026. UPI ref no. 123..." / "...from XX4321 to X on 05-Sep-26. UPI ref no. 123"
// "Sent Rs.120.00 from Kotak Bank AC X4321 to a@ybl on 23-07-26.UPI Ref 123..." / "...Kotak Bank A/c X4321 to NAME on 23-07-26. UPI Ref 123"
const SENT = new RegExp(String.raw`^Sent ${AMT} from (?:Kotak Bank A(?:C|/c) )?X+\d+ to (.+?) on ${DATE}\.? ?UPI [Rr]ef(?: no\.)? ?:?(\d+)`);
// "Rs.450.00 spent via Kotak DEBIT Card XX1234 at WWW AMAZON IN on 26/11/2026. Avl bal ..."
const CARD = new RegExp(String.raw`^${AMT} spent via Kotak Debit Card XX\d+ at (.+?) on ${DATE}`, 'i');

export function parseKotak(text: string): ParsedCapture | null {
  let m = CREDIT.exec(text);
  const is811 = !m && !!(m = CREDIT_811.exec(text));
  if (m) {
    const [amt, tail, from] = is811 ? [m[1], m[3], m[2]] : [m[1], m[2], m[3]];
    const vpa = from.includes('@') ? from : undefined;
    return {
      amount: paise(amt),
      direction: 'credit',
      merchantRaw: clean(from), // sender VPA or name is the counterparty identity for credits
      upiRefNo: m[7],
      timestamp: date(m[4], m[5], m[6]),
      accountTail: tail,
      senderVpa: vpa,
    };
  }
  if ((m = SENT.exec(text))) {
    // Recipient is a VPA or a display name; a VPA lets direct transfer matching recognise your own accounts.
    return { amount: paise(m[1]), direction: 'debit', merchantRaw: clean(m[2]), upiRefNo: m[6], timestamp: date(m[3], m[4], m[5]) };
  }
  if ((m = CARD.exec(text))) {
    return { amount: paise(m[1]), direction: 'debit', merchantRaw: clean(m[2]), timestamp: date(m[3], m[4], m[5]) };
  }
  return null;
}
