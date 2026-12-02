jest.mock('@/llm/LlamaService', () => ({ complete: jest.fn(), release: jest.fn(async () => {}) }));
jest.mock('@/llm/model', () => ({ isModelReady: jest.fn() }));
import { complete } from '@/llm/LlamaService';
import { isModelReady } from '@/llm/model';
import { buildInsightPrompt, offlineInsight, biggestChange, generateInsight, notedSpends, _clearInsightCache } from '../InsightService';

const months = [{ month: '2026-05', total: 4200000 }, { month: '2026-06', total: 3850000 }, { month: '2026-07', total: 4600000 }];
beforeEach(() => { jest.clearAllMocks(); _clearInsightCache(); });

test('prompt is built from monthly totals and the biggest category change, and asks for one short sentence', () => {
  const p = buildInsightPrompt(months, { name: 'Food', delta: 150000 });
  expect(p).toContain('2026-05');
  expect(p).toContain('46,000');
  expect(p).toMatch(/Food.*1,500/);
  expect(p).toMatch(/one short sentence/i);
  expect(p).not.toContain('internal_transfer');
});

test('offline fallback: static line without data, category change with data', () => {
  expect(offlineInsight()).toBe('Your spending is on track. Review the trends chart for details.');
  expect(offlineInsight({ name: 'Food', delta: 150000 })).toBe('Food spending rose by ₹1,500 versus last month.');
  expect(offlineInsight({ name: 'Food', delta: -150000 })).toBe('Food spending fell by ₹1,500 versus last month.');
});

test('biggestChange compares last two entries by absolute delta', () => {
  expect(biggestChange([{ name: 'A', values: [0, 10] }, { name: 'B', values: [50, 20] }])).toEqual({ name: 'B', delta: -30 });
  expect(biggestChange([{ name: 'A', values: [5, 5] }])).toBeUndefined();
});

test('uses the LLM when ready, and caches per month', async () => {
  (isModelReady as jest.Mock).mockReturnValue(true);
  (complete as jest.Mock).mockResolvedValue(' Spend is up to ₹46,000. ');
  expect(await generateInsight('2026-07', months)).toBe('Spend is up to ₹46,000.');
  await generateInsight('2026-07', months);
  expect(complete).toHaveBeenCalledTimes(1);
});

test('concurrent requests for a month share one LLM call', async () => {
  (isModelReady as jest.Mock).mockReturnValue(true);
  (complete as jest.Mock).mockResolvedValue('Hi');
  await Promise.all([generateInsight('2026-07', months), generateInsight('2026-07', months)]);
  expect(complete).toHaveBeenCalledTimes(1);
});

test('falls back offline when model missing, errors, or returns empty', async () => {
  (isModelReady as jest.Mock).mockReturnValue(false);
  expect(await generateInsight('2026-07', months, { name: 'Food', delta: 100 })).toContain('Food');
  expect(complete).not.toHaveBeenCalled();
  (isModelReady as jest.Mock).mockReturnValue(true);
  (complete as jest.Mock).mockRejectedValue(new Error('x'));
  expect(await generateInsight('2026-06', months)).toBe(offlineInsight());
  (complete as jest.Mock).mockResolvedValue('  ');
  expect(await generateInsight('2026-05', months)).toBe(offlineInsight());
});

test('model insight is cleaned: no chatty preamble or quotes, only the first complete sentence', () => {
  const { cleanInsight } = require('../InsightService');
  const raw = 'Okay, here’s a summary in 2 sentences, keeping it simple and using Indian English:\n\n“Your spending rose to ₹1,457 this month. Keep an eye on food orders. Also consider';
  expect(cleanInsight(raw)).toBe('Your spending rose to ₹1,457 this month.'); // one sentence: short beats wordy
  expect(cleanInsight('Sure! Here is the summary:')).toBeNull();      // nothing usable → offline insight
  expect(cleanInsight('"You spent ₹900 less than last month."')).toBe('You spent ₹900 less than last month.');
});

test('a rambling sentence is dropped for the plain insight', () => {
  const { cleanInsight } = require('../InsightService');
  expect(cleanInsight('You ' + 'spent a lot on many different things across the month including food and travel and shopping and bills and more. ')).toBeNull();
});

test('an echoed instruction or a sentence without a number is not an insight', () => {
  const { cleanInsight } = require('../InsightService');
  expect(cleanInsight('No introduction, no quotes.')).toBeNull();
  expect(cleanInsight('Try to spend wisely this month.')).toBeNull();
  expect(cleanInsight('Food is up ₹1,500 this month; cook at home twice a week.')).toBe('Food is up ₹1,500 this month; cook at home twice a week.');
});

test('a sentence with a number that is not in the data is rejected (made-up figures never show)', () => {
  const { cleanInsight } = require('../InsightService');
  const facts = [145700, 150000]; // paise the model was given
  expect(cleanInsight('₹1,000 spent on groceries this month, likely due to consistent weekly shopping.', facts)).toBeNull();
  expect(cleanInsight('Food is up ₹1,500 this month; cook at home twice a week.', facts)).toBe('Food is up ₹1,500 this month; cook at home twice a week.');
  expect(cleanInsight('You spent ₹1,457 in total this month.', facts)).toBe('You spent ₹1,457 in total this month.');
});

test('no spending at all: the model is not asked and the plain line shows', async () => {
  (isModelReady as jest.Mock).mockReturnValue(true);
  (complete as jest.Mock).mockResolvedValue('₹1,000 spent on groceries this month.');
  const zero = [{ month: '2026-10', total: 0 }, { month: '2026-11', total: 0 }];
  expect(await generateInsight('2026-11', zero)).toBe(offlineInsight());
  expect(complete).not.toHaveBeenCalled();
});

test('model-written insights can be turned off: the plain line shows and the model is not asked', async () => {
  const { setAiFeatureOn } = require('@/llm/aiFeatures');
  (isModelReady as jest.Mock).mockReturnValue(true);
  (complete as jest.Mock).mockResolvedValue('Spend is up to ₹46,000.');
  await setAiFeatureOn('insights', false);
  expect(await generateInsight('2026-07', months, { name: 'Food', delta: 150000 })).toBe(offlineInsight({ name: 'Food', delta: 150000 }));
  expect(complete).not.toHaveBeenCalled();
  await setAiFeatureOn('insights', true);
});

test('notes: only this month\'s noted debits, biggest first, fed to the prompt; their amounts are allowed figures', async () => {
  const at = (m: number) => new Date(2026, m, 5);
  const mk = (note: string | null, amount: number, m = 6, direction = 'debit') => ({ note, amount, direction, categoryId: 'g', occurredAt: at(m) });
  const key = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
  const notes = notedSpends([mk('coffee  powder', 85100), mk(null, 99999), mk('old', 5000, 5), mk('refund', 700, 6, 'credit'), mk('milk', 6000)], '2026-07', { g: 'Groceries' }, key);
  expect(notes).toEqual([{ note: 'coffee powder', category: 'Groceries', amount: 85100 }, { note: 'milk', category: 'Groceries', amount: 6000 }]);
  expect(buildInsightPrompt(months, undefined, notes)).toMatch(/coffee powder \(Groceries\): ₹851/);

  (isModelReady as jest.Mock).mockReturnValue(true);
  (complete as jest.Mock).mockResolvedValue('You spent ₹851 on coffee powder this month.');
  expect(await generateInsight('2026-07', months, undefined, notes)).toBe('You spent ₹851 on coffee powder this month.');
  // a new note is a different question: not served from the cache
  await generateInsight('2026-07', months, undefined, [notes[1]]);
  expect(complete).toHaveBeenCalledTimes(2);
});
