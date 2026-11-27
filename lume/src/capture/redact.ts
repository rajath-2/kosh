// What Lume stores of a capture is the transaction only: amount, counterparty, ref, time. Account/card numbers and
// balances are cut before the text is saved (or backed up, or shown to the model). Parsers still see the original
// text in memory, so account attribution keeps working.
const MASK = '••••';
const BALANCE = /\b(?:avl\.?\s*bal(?:ance)?|avlbal|available\s+bal(?:ance)?|total\s+bal|avlbl\s+amt|bal)\s*[:\-]?\s*(?:rs\.?|inr|₹)?\s*[\d,]+(?:\.\d+)?(?:\s*(?:cr|dr)\b)?(?:\s*\([^)]*\))?/gi;
const ACCOUNT = /\b((?:a\/?c|acct|account|card)\.?(?:\s+no\.?)?(?:\s+ending(?:\s+in)?)?\s*)[Xx*.]*\d{3,}/gi;
const MASKED_NUMBER = /(?:\b[Xx*]{2,}|\.{2,})\d{2,}\b/g; // XX4321, XXXXXX4321, ...1234 wherever they appear

export function redact(text: string): string {
  return text.replace(BALANCE, '').replace(ACCOUNT, `$1${MASK}`).replace(MASKED_NUMBER, MASK).replace(/[ \t]{2,}/g, ' ').trim();
}
