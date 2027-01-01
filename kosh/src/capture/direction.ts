// A message about a payment often names both sides ("debited from A/c ... and credited to SHOP"): what it says first about
// the user's own side decides. "credited to" someone else is money that left.
const MINE = String.raw`(?:your|my|the|a\/?c|acct?|account|bank|savings|wallet|card|upi|[xX*•.]+\d*)(?![a-z])`;
const IN = new RegExp(String.raw`\b(?:paid|sent) you\b|\breceived\b(?! by\b)|\bcredited\b(?! (?:successfully )?to (?!${MINE}))|\b(?:paid|sent|transferred) to your\b`, 'i');
const OUT = new RegExp(String.raw`\bdebited\b|\bdr\.? from\b|\bspent\b|\bwithdrawn\b|\bdeducted\b|\btransferred from (?:your )?(?:a\/?c|acct?|account)\b|\byou(?:'ve| have)? (?:paid|sent)\b|\b(?:paid|sent) to (?!you)|(?:^|[.:!]\s*)(?:paid|sent)\s*(?:rs|inr|₹)|\bcredited (?:successfully )?to (?!${MINE})`, 'i');
const CAME_BACK = /\b(refund\w*|revers\w*|failed)\b/i; // may tell of both the payment and its return

/** Which way the money went when the wording settles it, else null. Trusted over the model and learned shapes. */
export function directionFromText(text: string): 'debit' | 'credit' | null {
  if (CAME_BACK.test(text)) return null;
  const i = text.search(IN), o = text.search(OUT);
  if (i < 0 && o < 0) return null;
  return o < 0 || (i >= 0 && i < o) ? 'credit' : 'debit';
}
