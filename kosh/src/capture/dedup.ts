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

// Token-overlap similarity: |intersection| / min(|a|, |b|), tokens = alphanumeric words
export function merchantSimilarity(a: string, b: string): number {
  const ta = tokenize(a), tb = tokenize(b);
  if (ta.length === 0 || tb.length === 0) return 0;
  const setB = new Set(tb);
  const overlap = ta.filter(t => setB.has(t)).length;
  return overlap / Math.min(ta.length, tb.length);
}

function tokenize(s: string): string[] {
  return s.toLowerCase().match(/[a-z0-9]+/g) ?? [];
}
