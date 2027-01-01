import { Q, Database } from '@nozbe/watermelondb';
import CaptureTemplate from '@/db/models/CaptureTemplate';
import { CaptureChannel, ParsedCapture } from './types';
import { directionFromText } from './direction';

// Learned message shapes: when the model (or the user) fills an unknown capture, the filled amount and merchant
// must appear verbatim in the text (that also checks the model didn't invent them). The text around them, with every
// number masked, becomes a pattern for that sender; the next message of the same shape parses without the model.

const NUM = /\d[\d,]*(?:\.\d+)?/g;
const NUM_RE = String.raw`\d[\d,]*(?:\.\d+)?`;
const AMOUNT_GROUP = String.raw`(\d[\d,]*(?:\.\d{1,2})?)`;
const MERCHANT_GROUP = '(.+?)';

const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const toPaise = (s: string) => Math.round(parseFloat(s.replace(/,/g, '')) * 100);
// Literal text: numbers (balances, refs, dates, account tails) vary per message; whitespace varies too.
const literal = (s: string) => s.split(NUM).map(part => escape(part).replace(/\s+/g, String.raw`\s+`)).join(NUM_RE);

/** Same bank, any DLT route: JD-KOTAKD-S and VM-KOTAKD both key as KOTAKD. Notifications key by package. */
export function sourceKey(channel: CaptureChannel | string, source: string): string {
  if (channel !== 'sms') return source;
  const m = /^[A-Z]{2}-([A-Z0-9]+?)(?:-[A-Z])?$/.exec(source);
  return m ? m[1] : source;
}

export interface Template { pattern: string; amountFirst: boolean }

export function deriveTemplate(text: string, amountPaise: number, merchant: string): Template | null {
  const m = merchant.trim();
  if (amountPaise <= 0 || m.length < 2) return null;
  let amt: { start: number; end: number } | null = null;
  for (const x of text.matchAll(NUM)) {
    if (toPaise(x[0]) === amountPaise) { amt = { start: x.index!, end: x.index! + x[0].length }; break; }
  }
  const mStart = text.toLowerCase().indexOf(m.toLowerCase()); // the model often normalises case ("Zomato" for "ZOMATO")
  if (!amt || mStart < 0) return null;
  const mer = { start: mStart, end: mStart + m.length };
  if (mer.start < amt.end && amt.start < mer.end) return null; // overlapping: merchant is the number
  const amountFirst = amt.start < mer.start;
  const [a, b] = amountFirst ? [amt, mer] : [mer, amt];
  const [ga, gb] = amountFirst ? [AMOUNT_GROUP, MERCHANT_GROUP] : [MERCHANT_GROUP, AMOUNT_GROUP];
  // Only the text up to a little past the last slot is structure; what follows (balances, links, footers) varies.
  const tail = /^[^\d]{0,20}/.exec(text.slice(b.end))![0];
  if (!amountFirst && tail.trim() === '') return null; // a trailing merchant needs a literal after it to stop at
  const pattern = '^' + literal(text.slice(0, a.start)) + ga + literal(text.slice(a.end, b.start)) + gb + literal(tail);
  return { pattern, amountFirst };
}

export function applyTemplate(t: Template, text: string): { amount: number; merchantRaw: string } | null {
  let m: RegExpExecArray | null;
  try { m = new RegExp(t.pattern).exec(text); } catch { return null; }
  if (!m) return null;
  const [amt, merchant] = t.amountFirst ? [m[1], m[2]] : [m[2], m[1]];
  const amount = toPaise(amt);
  const merchantRaw = merchant.replace(/\s+/g, ' ').trim();
  return amount > 0 && merchantRaw ? { amount, merchantRaw } : null;
}

export async function parseLearned(db: Database, channel: CaptureChannel, source: string, text: string, receivedAt: number): Promise<ParsedCapture | null> {
  const templates = await db.get<CaptureTemplate>('capture_templates').query(Q.where('source_key', sourceKey(channel, source))).fetch();
  for (const t of templates) {
    const hit = applyTemplate(t, text);
    if (hit) return { ...hit, direction: directionFromText(text) ?? t.direction, timestamp: receivedAt };
  }
  return null;
}

/** Learns the shape of `text` unless an existing template already parses it. Must be called inside db.write. */
export async function learnTemplate(db: Database, channel: CaptureChannel, source: string, text: string, fields: { amount: number; merchantRaw: string; direction: 'debit' | 'credit' }): Promise<boolean> {
  if (channel !== 'sms' && channel !== 'notification') return false;
  const t = deriveTemplate(text, fields.amount, fields.merchantRaw);
  if (!t || !applyTemplate(t, text)) return false;
  const key = sourceKey(channel, source);
  const coll = db.get<CaptureTemplate>('capture_templates');
  const existing = await coll.query(Q.where('source_key', key)).fetch();
  if (existing.some(e => applyTemplate(e, text))) return false;
  await coll.create(r => { r.sourceKey = key; r.pattern = t.pattern; r.amountFirst = t.amountFirst; r.direction = fields.direction; });
  return true;
}
