import { directionFromText } from '@/capture/direction';

// Rupees (number or text like "1,250.50", "₹450", "Rs. 45") -> integer paise; NaN if unusable.
export function toPaise(v: unknown): number {
  const n = typeof v === 'string' ? parseFloat(v.replace(/,|₹|rs\.?|inr|\s/gi, '')) : v;
  return typeof n === 'number' && Number.isFinite(n) ? Math.round(n * 100) : NaN;
}

// Indian digit grouping: 1,23,456.78. Input is paise (integer).
export function formatINR(paise: number): string {
  const sign = paise < 0 ? '-' : '';
  const abs = Math.abs(paise);
  const rupees = Math.floor(abs / 100);
  const p = abs % 100;
  return `${sign}₹${rupees.toLocaleString('en-IN')}.${String(p).padStart(2, '0')}`;
}

export function formatINRCompact(paise: number): string {
  const r = Math.round(paise / 100);
  if (r >= 100000) return `₹${(r / 100000).toFixed(1).replace(/\.0$/, '')}L`;
  if (r >= 1000) return `₹${(r / 1000).toFixed(1).replace(/\.0$/, '')}k`;
  return `₹${r}`;
}

/** What an unread bank message most likely says, to start the fill-in form with: the first rupee amount and which way it went. */
export function guessFromMessage(text: string): { amount: string; direction: 'debit' | 'credit' } {
  return {
    amount: /(?:rs\.?|inr|₹)\s*:?\s*(\d[\d,]*(?:\.\d+)?)/i.exec(text)?.[1] ?? '',
    direction: directionFromText(text) ?? (/\brefund(ed)?\b/i.test(text) && !/\b(debited|spent|sent|paid)\b/i.test(text) ? 'credit' : 'debit'),
  };
}
