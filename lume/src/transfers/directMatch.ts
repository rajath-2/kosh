import { ParsedCapture } from '@/capture/types';

export interface OwnAccountRef { id: string; upiVpa?: string | null; accountTail?: string | null; }

// Direct match ONLY decides "is this an internal transfer" — NEVER writes account_ref (source attribution owns that).
const norm = (v?: string | null) => (v ?? '').trim().toLowerCase();

// `sourceAccountId` = the row's own attributed account; a row never matches itself.
export function tryDirectMatch(parsed: ParsedCapture, ownAccounts: OwnAccountRef[], sourceAccountId?: string | null): { category: 'internal_transfer' } | null {
  for (const acc of ownAccounts) {
    if (sourceAccountId && acc.id === sourceAccountId) continue;
    const vpa = norm(acc.upiVpa);
    const hit = parsed.direction === 'debit'
      // Money LEFT your account — check RECIPIENT identity
      ? (vpa && norm(parsed.merchantRaw) === vpa) ||
        (parsed.counterpartyAccountTail && parsed.counterpartyAccountTail === acc.accountTail)
      // Money ENTERED your account — check SENDER identity ONLY. No sender identity (BOB credits) → null; pair matching is load-bearing.
      : (vpa && norm(parsed.senderVpa) === vpa) ||
        (parsed.senderAccountTail && parsed.senderAccountTail === acc.accountTail);
    if (hit) return { category: 'internal_transfer' };
  }
  return null;
}
