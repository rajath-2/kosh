import { complete, release } from '@/llm/LlamaService';
import { isModelReady } from '@/llm/model';
import { isAiFeatureOn } from '@/llm/aiFeatures';
import { formatINR } from '@/format/currency';

export interface Change { name: string; delta: number }
/** A spend the user annotated ("coffee powder"), so the insight can say what money went on. */
export interface NotedSpend { note: string; category: string; amount: number }
const MAX_NOTES = 8;

/** This month's noted debits, biggest first, capped so the prompt stays small. */
export function notedSpends(txns: { note: string | null; direction: string; amount: number; categoryId: string; occurredAt: Date }[], month: string, categoryName: Record<string, string>, monthOf: (d: Date) => string): NotedSpend[] {
  return txns.filter(t => t.note && t.direction === 'debit' && t.amount > 0 && monthOf(t.occurredAt) === month)
    .sort((a, b) => b.amount - a.amount).slice(0, MAX_NOTES)
    .map(t => ({ note: t.note!.replace(/\s+/g, ' ').trim(), category: categoryName[t.categoryId] ?? 'Other', amount: t.amount }));
}

// Pure prompt builder: monthly totals plus the user's own notes (no merchants, no system-category keys); nothing leaves the device.
export function buildInsightPrompt(months: { month: string; total: number }[], change?: Change, notes: NotedSpend[] = []): string {
  const rupees = (p: number) => `₹${(Math.abs(p) / 100).toLocaleString('en-IN')}`;
  const lines = months.map(m => `${m.month}: ${rupees(m.total)}`);
  const fact = change ? `\nBiggest change vs last month: ${change.name} ${change.delta > 0 ? 'up' : 'down'} ${rupees(change.delta)}.` : '';
  const noted = notes.length ? `\nWhat you noted you spent on this month:\n${notes.map(n => `- ${n.note} (${n.category}): ${rupees(n.amount)}`).join('\n')}` : '';
  return `You are Kosh, a personal finance assistant. Monthly spending:\n${lines.join('\n')}${fact}${noted}\n\nWrite one short sentence (under 18 words) with the most useful observation and a specific ₹ amount.\nExample: Food is up ₹1,200 this month; cooking at home twice a week would cover it.\nSentence:`;
}

/** Biggest month-over-month category change from the last two values of each series. */
export function biggestChange(cats: { name: string; values: number[] }[]): Change | undefined {
  let best: Change | undefined;
  for (const c of cats) {
    const n = c.values.length;
    if (n < 2) continue;
    const delta = c.values[n - 1] - c.values[n - 2];
    if (delta !== 0 && (!best || Math.abs(delta) > Math.abs(best.delta))) best = { name: c.name, delta };
  }
  return best;
}

/**
 * Small models pad answers ("Okay, here's a summary…:"), quote themselves and ramble. Keep the first complete
 * sentence after any preamble, without quotes; null (plain insight instead) when none is left or it runs long.
 */
export function cleanInsight(raw: string, facts?: number[]): string | null {
  let t = raw.trim();
  const colon = t.search(/:\s*\n/); // "Here is the summary:\n\n…"
  if (colon >= 0 && colon < 160) t = t.slice(colon + 1);
  t = t.replace(/^(okay|ok|sure|certainly|here(’|')s|here is)[^.!?\n]*:\s*$/gim, '').replace(/["“”]/g, '').trim();
  const sentences = t.match(/[^.!?]+[.!?]/g)?.map(x => x.trim()).filter(x => !/:$/.test(x) && !/^(okay|ok|sure|certainly|of course)[.!]$/i.test(x)) ?? [];
  const first = sentences[0];
  // A real observation cites a number; this also rejects echoed instructions and generic advice.
  if (!first || !/\d/.test(first) || first.split(/\s+/).length > 20) return null;
  // Grounding: every figure must be one of the facts it was given (paise → whole rupees); invented numbers fail.
  if (facts) {
    const allowed = new Set(facts.map(p => Math.round(Math.abs(p) / 100)));
    const nums = (first.match(/\d[\d,]*(\.\d+)?/g) ?? []).map(n => Math.round(parseFloat(n.replace(/,/g, ''))));
    if (nums.some(n => !allowed.has(n))) return null;
  }
  return first;
}

export const offlineInsight = (change?: Change): string =>
  change
    ? `${change.name} spending ${change.delta > 0 ? 'rose' : 'fell'} by ${formatINR(Math.abs(change.delta)).replace(/\.00$/, '')} versus last month.`
    : 'Your spending is on track. Review the trends chart for details.';

// shortcut: cached per month key for the app session, so it can go stale as new transactions arrive; persist/invalidate on data change if that matters.
// In-flight promises are cached too so concurrent callers share one LLM call; failures/empty results are evicted so a later model download is picked up.
const cache = new Map<string, Promise<string | null>>();
export const _clearInsightCache = () => cache.clear();

/** Never throws: LLM missing/failing/empty -> offline insight. Callers show offlineInsight() while this resolves. */
export async function generateInsight(month: string, months: { month: string; total: number }[], change?: Change, notes: NotedSpend[] = []): Promise<string> {
  if (!isModelReady() || (months.every(m => m.total === 0) && !change)) return offlineInsight(change); // nothing to say: don't invite invention
  if (!(await isAiFeatureOn('insights').catch(() => true))) return offlineInsight(change);
  const key = notes.length ? `${month}|${JSON.stringify(notes)}` : month; // a new or edited note asks again
  let p = cache.get(key);
  if (!p) {
    p = complete(buildInsightPrompt(months, change, notes), 48).then(t => cleanInsight(t, [...months.map(m => m.total), ...(change ? [change.delta] : []), ...notes.map(n => n.amount)])).catch(() => null)
      .finally(() => { release().catch(e => console.error('LLM release failed', e)); });
    cache.set(key, p);
    p.then(t => { if (!t && cache.get(key) === p) cache.delete(key); });
  }
  return (await p) ?? offlineInsight(change);
}
