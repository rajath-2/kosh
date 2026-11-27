export function shouldShowFallback(t: { status: string; amount: number; merchantRaw: string }): boolean {
  return t.status === 'needs_review' && t.amount > 0 && !!t.merchantRaw && t.merchantRaw !== '[unparsed]';
}

type Cat = { id: string; name: string; systemKey: string | null };

/** Used categories (count>0) by count desc, then cold-start Food/Other fill up to 2. System categories never offered. */
export function rankTopCategories(cats: Cat[], usedCategoryIds: string[]): { id: string; name: string }[] {
  const counts = new Map<string, number>();
  for (const id of usedCategoryIds) counts.set(id, (counts.get(id) ?? 0) + 1);
  const user = cats.filter(c => c.systemKey === null);
  const used = user.filter(c => (counts.get(c.id) ?? 0) > 0).sort((a, b) => counts.get(b.id)! - counts.get(a.id)!);
  const fill = user.filter(c => ['Food', 'Other'].includes(c.name) && !used.includes(c));
  return [...used, ...fill].slice(0, 2).map(c => ({ id: c.id, name: c.name }));
}

export const CUSTOM_ACTION = 'custom';
export const catActionId = (id: string) => `cat:${id}`;

export type ParsedAction = { kind: 'category'; categoryId: string } | { kind: 'custom' } | null;
export function parseActionId(actionId: string): ParsedAction {
  if (actionId === CUSTOM_ACTION) return { kind: 'custom' };
  if (actionId.startsWith('cat:') && actionId.length > 4) return { kind: 'category', categoryId: actionId.slice(4) };
  return null;
}

/** Fallback buttons: the LLM's best guess (if any) first, then the usage ranking; max 2, no duplicates. */
export function fallbackChoices(guess: { id: string; name: string } | null, ranked: { id: string; name: string }[]) {
  return [...(guess ? [guess] : []), ...ranked.filter(c => c.id !== guess?.id)].slice(0, 2);
}
