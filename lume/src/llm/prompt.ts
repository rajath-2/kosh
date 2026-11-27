// Pure prompt building + response parsing (no native imports so jest can load it).
export interface CategorizationResponse { category: string; confidence: number; }
export interface CandidateCategory { name: string; systemKey: string | null; }

// Callers (autoCategorize gate) apply this; the parser still returns the raw confidence so it can be stored.
export const MIN_CONFIDENCE = 0.75;
export const meetsThreshold = (c: CategorizationResponse): boolean => c.confidence >= MIN_CONFIDENCE;
const MAX_TEXT = 600; // keeps the prompt well under n_ctx 2048
const clip = (t: string) => (t.length > MAX_TEXT ? t.slice(0, MAX_TEXT) : t);

export function candidateNames(categories: CandidateCategory[]): string[] {
  return categories.filter(c => c.systemKey === null).map(c => c.name);
}

export function buildCategorizationPrompt(args: {
  rawCaptureText: string; secondaryCaptureText: string | null;
  merchantRaw: string; amountPaise: number; direction: 'debit' | 'credit';
  categories: CandidateCategory[];
}): string {
  const lines = [
    'You are a precise expense categorizer for Indian banking transactions.',
    `Categories (pick EXACTLY one): ${candidateNames(args.categories).join(', ')}`,
    'Return JSON only: {"category": "Exact Category Name", "confidence": 0.0-1.0}',
    '',
    `Transaction text: "${clip(args.rawCaptureText)}"`,
  ];
  if (args.secondaryCaptureText) lines.push(`Additional text: "${clip(args.secondaryCaptureText)}"`);
  lines.push(
    `Merchant: "${args.merchantRaw}"`,
    `Amount: Rs. ${(args.amountPaise / 100).toFixed(2)}`,
    `Direction: ${args.direction}`,
  );
  return lines.join('\n');
}

// Extracts the first balanced {...} object from noisy model output.
export function firstJsonObject(raw: string): string | null {
  const start = raw.indexOf('{');
  if (start < 0) return null;
  let depth = 0, inStr = false, esc = false;
  for (let i = start; i < raw.length; i++) {
    const ch = raw[i];
    if (inStr) { if (esc) esc = false; else if (ch === '\\') esc = true; else if (ch === '"') inStr = false; continue; }
    if (ch === '"') inStr = true;
    else if (ch === '{') depth++;
    else if (ch === '}' && --depth === 0) return raw.slice(start, i + 1);
  }
  return null;
}

// Null only for malformed output, out-of-range confidence, or a name not in allowedNames (case/trim-insensitive).
export function parseCategorizationResponse(raw: string, allowedNames: string[]): CategorizationResponse | null {
  const obj = firstJsonObject(raw);
  if (!obj) return null;
  let j: any;
  try { j = JSON.parse(obj); } catch { return null; }
  if (typeof j?.category !== 'string' || typeof j.confidence !== 'number') return null;
  if (!Number.isFinite(j.confidence) || j.confidence < 0 || j.confidence > 1) return null;
  const key = j.category.trim().toLowerCase();
  const category = allowedNames.find(n => n.trim().toLowerCase() === key);
  return category ? { category, confidence: j.confidence } : null;
}

export interface ExtractedCapture { amount: number; direction: 'debit' | 'credit'; merchant: string; }

export function buildExtractionPrompt(rawCaptureText: string, secondaryCaptureText: string | null): string {
  const lines = [
    'Extract the bank transaction from this Indian banking message.',
    'Return JSON only: {"amount": rupees as a number, "direction": "debit" or "credit", "merchant": "payee or payer name"}',
    '',
    `Message: "${clip(rawCaptureText)}"`,
  ];
  if (secondaryCaptureText) lines.push(`Additional text: "${clip(secondaryCaptureText)}"`);
  return lines.join('\n');
}

// Null for anything invalid: the row then stays unparsed. Amount is rupees in, integer paise out,
// and must appear in the source text as a number token (guards against invented amounts).
export function parseExtractionResponse(raw: string, sourceTexts: (string | null)[]): ExtractedCapture | null {
  const obj = firstJsonObject(raw);
  if (!obj) return null;
  let j: any;
  try { j = JSON.parse(obj); } catch { return null; }
  const amount = typeof j?.amount === 'number' ? Math.round(j.amount * 100) : NaN;
  const merchant = typeof j?.merchant === 'string' ? j.merchant.trim() : '';
  const direction = typeof j?.direction === 'string' ? j.direction.trim().toLowerCase() : '';
  if (!Number.isSafeInteger(amount) || amount <= 0 || !merchant || (direction !== 'debit' && direction !== 'credit')) return null;
  const inText = sourceTexts.some(t => (t ?? '').replace(/,/g, '').match(/\d+(?:\.\d+)?/g)?.some(n => Math.round(parseFloat(n) * 100) === amount));
  return inText ? { amount, direction, merchant } : null;
}
