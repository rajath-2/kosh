import { buildCategorizationPrompt, parseCategorizationResponse, parseExtractionResponse, meetsThreshold, MIN_CONFIDENCE } from '../prompt';

const cats = [
  { name: 'Food', systemKey: null }, { name: 'Transport', systemKey: null },
  { name: 'Internal Transfer', systemKey: 'internal_transfer' }, { name: 'Money Sent', systemKey: 'money_sent' },
  { name: 'Settlement', systemKey: 'settlement' }, { name: 'Uncategorized', systemKey: 'uncategorized' },
];
const base = { rawCaptureText: 'Debited Rs.450 at ZOMATO', secondaryCaptureText: null, merchantRaw: 'ZOMATO', amountPaise: 45000, direction: 'debit' as const, categories: cats };
const allowed = ['Food', 'Transport'];

test('prompt filters system categories out of candidates even when supplied', () => {
  const p = buildCategorizationPrompt(base);
  expect(p).toContain('Food, Transport');
  for (const s of ['Internal Transfer', 'Money Sent', 'Settlement', 'Uncategorized']) expect(p).not.toContain(s);
  expect(p).toContain('ZOMATO');
  expect(p).toContain('Rs. 450.00');
});

test('prompt includes secondary text only when present', () => {
  expect(buildCategorizationPrompt(base)).not.toContain('Additional text');
  expect(buildCategorizationPrompt({ ...base, secondaryCaptureText: 'UPI/123' })).toContain('Additional text: "UPI/123"');
});

test('parses valid JSON, including noisy output', () => {
  expect(parseCategorizationResponse('{"category": "Food", "confidence": 0.87}', allowed)).toEqual({ category: 'Food', confidence: 0.87 });
  expect(parseCategorizationResponse('Sure!\n```json\n{"category":"Food","confidence":0.9}\n```\n{"x":1}', allowed)).toEqual({ category: 'Food', confidence: 0.9 });
});

test('rejects malformed output and bad confidence types/ranges', () => {
  expect(parseCategorizationResponse('not json', allowed)).toBeNull();
  expect(parseCategorizationResponse('{"category":"Food","confidence":"high"}', allowed)).toBeNull();
  expect(parseCategorizationResponse('{"category":"Food","confidence":1.5}', allowed)).toBeNull();
  expect(parseCategorizationResponse('{"category":"Food","confidence":-0.1}', allowed)).toBeNull();
});

test('returns low confidence raw; meetsThreshold gates at 0.75', () => {
  expect(MIN_CONFIDENCE).toBe(0.75);
  const low = parseCategorizationResponse('{"category":"Food","confidence":0.74}', allowed)!;
  expect(low).toEqual({ category: 'Food', confidence: 0.74 });
  expect(meetsThreshold(low)).toBe(false);
  expect(meetsThreshold({ category: 'Food', confidence: 0.75 })).toBe(true);
});

test('matches category case-insensitively and returns canonical name', () => {
  expect(parseCategorizationResponse('{"category":" food ","confidence":0.9}', allowed)).toEqual({ category: 'Food', confidence: 0.9 });
});

test('rejects unknown and system category names', () => {
  expect(parseCategorizationResponse('{"category":"Gadgets","confidence":0.95}', allowed)).toBeNull();
  expect(parseCategorizationResponse('{"category":"Internal Transfer","confidence":0.95}', allowed)).toBeNull();
});

test('truncates long capture text', () => {
  const p = buildCategorizationPrompt({ ...base, rawCaptureText: 'x'.repeat(5000) });
  expect(p.length).toBeLessThan(1200);
});

test('parseExtractionResponse converts rupees to paise, requires the amount in the text, rejects invalid output', () => {
  const src = ['Rs. 1,250.50 debited at Zomato'];
  expect(parseExtractionResponse('sure {"amount": 1250.5, "direction": "Debit", "merchant": " Zomato "}', src)).toEqual({ amount: 125050, direction: 'debit', merchant: 'Zomato' });
  expect(parseExtractionResponse('{"amount": 1250.5, "direction": "debit", "merchant": "Z"}', [null, 'Rs 1250.50'])?.amount).toBe(125050);
  expect(parseExtractionResponse('{"amount": 999, "direction": "debit", "merchant": "Z"}', src)).toBeNull(); // invented
  const ok = ['5 paid'];
  for (const bad of ['nope', '{"amount":0,"direction":"debit","merchant":"x"}', '{"amount":"5","direction":"debit","merchant":"x"}',
    '{"amount":5,"direction":"sideways","merchant":"x"}', '{"amount":5,"direction":"debit","merchant":" "}']) {
    expect(parseExtractionResponse(bad, ok)).toBeNull();
  }
});
