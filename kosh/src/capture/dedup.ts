import { ParsedCapture } from './types';

const WINDOW_MS = 5 * 60 * 1000;
const SIMILARITY_THRESHOLD = 0.5;

interface ExistingRow { amount: number; direction: 'debit' | 'credit'; merchant_raw: string; upi_ref_no: string | null; occurred_at: number; }

export function isDuplicate(existing: ExistingRow, parsed: ParsedCapture): boolean {
  const sameAmount = existing.amount === parsed.amount;
  const sameDirection = existing.direction === parsed.direction;
  const withinWindow = Math.abs(existing.occurred_at - parsed.timestamp) <= WINDOW_MS;
  const bothHaveRef = !!(existing.upi_ref_no && parsed.upiRefNo);

  return sameAmount && sameDirection && withinWindow && (
    bothHaveRef ? existing.upi_ref_no === parsed.upiRefNo
                : merchantSimilarity(existing.merchant_raw, parsed.merchantRaw) >= SIMILARITY_THRESHOLD
  );
}

// Token-overlap similarity: |intersection| / min(|a|, |b|), tokens = alphanumeric words, UPI handles (@ybl) left out
export function merchantSimilarity(a: string, b: string): number {
  const ta = tokenize(a), tb = tokenize(b);
  if (ta.length === 0 || tb.length === 0) return 0;
  const setB = new Set(tb);
  const overlap = ta.filter(t => setB.has(t)).length;
  return overlap / Math.min(ta.length, tb.length);
}

/**
 * Names that differ but can't be told apart: one side is blank, or one is a UPI ID and the other a display name
 * ("q123456@ybl" and "Ravi Stores"). Two display names, or two UPI IDs, that differ are different payees.
 */
export function namesIncomparable(a: string, b: string): boolean {
  return !a.trim() || !b.trim() || a.includes('@') !== b.includes('@');
}

// UPI IDs that payment companies generate for a shop's QR code say nothing about its name.
const QR_PREFIX = /^(paytmqr|paytm|bharatpe|gpay|phonepe|vyapar|razorpay|eazypay|getepay|pinelabs|ibkpos|mab|q)/;

/** Evidence that a UPI ID and a display name are different payees: the ID spells a name of its own, and not this one. */
export function namesConflict(a: string, b: string): boolean {
  if (!namesIncomparable(a, b) || !a.trim() || !b.trim()) return false;
  const [vpa, name] = a.includes('@') ? [a, b] : [b, a];
  const id = vpa.split('@')[0].toLowerCase().replace(QR_PREFIX, '');
  if (!/[a-z]{4}/.test(id)) return false;
  const letters = id.replace(/[^a-z]/g, '');
  return !tokenize(name).some(w => w.length >= 3 && letters.includes(w.replace(/\d/g, '') || '-'));
}

/** A copy merged into a row without a matching ref or name. `took` = what the row got from it, given back if it is split off. */
export interface MergedGuess {
  channel: string; source: string; text: string; entries: string[]; amount: number; direction: 'debit' | 'credit';
  merchantRaw: string; upiRefNo: string | null; occurredAt: number; account: string | null;
  names: [string, string]; took: { ref: boolean; name: boolean; account: boolean };
}

function tokenize(s: string): string[] {
  return s.replace(/@\S+/g, '').toLowerCase().match(/[a-z0-9]+/g) ?? [];
}
