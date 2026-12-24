// A tapped "Categorize transaction" notification asks for its transaction to be opened. The tap can arrive before any
// screen exists (cold start), so the id waits here until the tabs take it.
let pending: string | null = null;
const listeners = new Set<() => void>();

export function requestOpen(transactionId: string): void {
  pending = transactionId;
  listeners.forEach(l => l());
}
export function takeOpenRequest(): string | null {
  const id = pending;
  pending = null;
  return id;
}
export const onOpenRequest = (l: () => void) => { listeners.add(l); return () => { listeners.delete(l); }; };
