import { Q, Database } from '@nozbe/watermelondb';
import { database as defaultDatabase } from '@/db';
import Transaction from '@/db/models/Transaction';
import Category from '@/db/models/Category';
import CategoryMerchantMap from '@/db/models/CategoryMerchantMap';
import { normalizeMerchantKey } from '@/capture/merchantKey';
import { CaptureService, captureService } from '@/capture/CaptureService';
import { categorize, complete, release } from '@/llm/LlamaService';
import { isModelReady } from '@/llm/model';
import { buildExtractionPrompt, parseExtractionResponse, MIN_CONFIDENCE } from '@/llm/prompt';
import { isAiFeatureOn } from '@/llm/aiFeatures';
import { maybeShowFallback, cancelFallback } from '@/notifications/FallbackNotifier';

export const MAX_BATCH = 10; // LLM calls per run, extraction + categorization combined
export const GUESS_FLOOR = 0.5; // below this a guess is not shown as a fallback button

interface Row {
  status: string; amount: number; merchantRaw: string;
  linkedTransactionId?: string | null; confidence?: number | null; systemKey?: string | null;
}

// Not yet attempted at its current text: still needs review, unlinked, no stored confidence, not system-categorized.
const pending = (r: Row) =>
  r.status === 'needs_review' && !r.linkedTransactionId && r.confidence == null
  && (r.systemKey == null || r.systemKey === 'uncategorized');

export const isUnparsedRow = (r: Row) => r.amount <= 0 || r.merchantRaw === '[unparsed]';

export function selectBatch<T extends Row>(rows: T[]): T[] {
  return rows.filter(r => pending(r) && !isUnparsedRow(r)).slice(0, MAX_BATCH);
}

export function selectUnparsed<T extends Row>(rows: T[]): T[] {
  return rows.filter(r => pending(r) && isUnparsedRow(r)).slice(0, MAX_BATCH);
}

export const isHighConfidence = (c: number): boolean => c >= MIN_CONFIDENCE;

export function learnedLookup(map: { merchantKey: string; categoryId: string }[], merchantRaw: string): string | null {
  const key = normalizeMerchantKey(merchantRaw);
  if (key === '') return null;
  return map.find(m => m.merchantKey === key)?.categoryId ?? null;
}

export class CategorizationEngine {
  private running = false;
  constructor(private injectedDb?: Database, private service: CaptureService = captureService) {}
  private get db(): Database { return this.injectedDb ?? defaultDatabase; }

  private async rows(): Promise<{ txn: Transaction; row: Row & { id: string } }[]> {
    const cats = await this.db.collections.get<Category>('categories').query().fetch();
    const sys = new Map(cats.map(c => [c.id, c.systemKey]));
    const txns = await this.db.collections.get<Transaction>('transactions')
      .query(Q.where('status', 'needs_review'), Q.sortBy('occurred_at', Q.desc)).fetch();
    return txns.map(txn => ({ txn, row: {
      id: txn.id, status: txn.status, amount: txn.amount, merchantRaw: txn.merchantRaw,
      linkedTransactionId: txn.linkedTransactionId, confidence: txn.confidence, systemKey: sys.get(txn.categoryId) ?? null,
    } }));
  }

  /** Returns the count categorized, or null when it did not run (no model, or already running). */
  async runBatch(): Promise<number | null> {
    if (this.running || !isModelReady()) return null;
    this.running = true;
    try { return await this.run(); } finally {
      this.running = false;
      release().catch(e => console.error('LLM release failed', e)); // don't keep the model resident between batches
    }
  }

  private async run(): Promise<number> {
    const t = this.db.collections.get<Transaction>('transactions');
    let calls = 0;
    // Independent switches (Settings → AI features); a failed read keeps the feature on.
    const [readOn, categorizeOn] = await Promise.all([isAiFeatureOn('readMessages').catch(() => true), isAiFeatureOn('categorize').catch(() => true)]);
    // Phase 1: LLM extraction for unparsed captures; success makes them eligible below.
    const all = await this.rows();
    const ids = new Set(readOn ? selectUnparsed(all.map(x => x.row)).map(r => r.id) : []);
    for (const { txn } of all.filter(x => ids.has(x.row.id))) {
      if (calls++ >= MAX_BATCH) break;
      try {
        const ex = parseExtractionResponse(await complete(buildExtractionPrompt(txn.rawCaptureText, txn.secondaryCaptureText), 96), [txn.rawCaptureText, txn.secondaryCaptureText]);
        if (ex) await this.service.updateUnparsed(txn.id, { amount: ex.amount, merchantRaw: ex.merchant, direction: ex.direction }, true);
        else await this.service.recordConfidence(txn.id, 0); // marker: don't re-ask every run; cleared when the row is filled
      } catch (e) { console.error('LLM extraction failed', e); }
    }

    // Phase 2: categorization. Fallback notifications already exist (ingest fires them); we cancel or upgrade them.
    const cats = await this.db.collections.get<Category>('categories').query().fetch();
    const map = await this.db.collections.get<CategoryMerchantMap>('category_merchant_map').query().fetch();
    const batch = selectBatch((await this.rows()).map(x => x.row));
    let done = 0;
    for (const r of batch) {
      const txn = await t.find(r.id);
      try {
        const learned = learnedLookup(map, txn.merchantRaw); // human correction: no LLM, keeps map provenance
        if (learned) {
          await this.service.applyLearnedCategory(txn.id, learned);
          await cancelFallback(txn.id); done++; continue;
        }
        if (!categorizeOn) continue; // your learned categories above still apply
        if (calls++ >= MAX_BATCH) break;
        const res = await categorize({
          rawCaptureText: txn.rawCaptureText, secondaryCaptureText: txn.secondaryCaptureText,
          merchantRaw: txn.merchantRaw, amountPaise: txn.amount, direction: txn.direction, categories: cats,
        });
        const cat = res && cats.find(c => c.systemKey === null && c.name === res.category);
        if (cat && isHighConfidence(res!.confidence)) {
          await this.service.autoCategorize(txn.id, cat.id, res!.confidence);
          await cancelFallback(txn.id); done++; continue;
        }
        // Raw confidence kept; 0 for no parseable answer marks the row attempted so it isn't re-asked every run.
        await this.service.recordConfidence(txn.id, res?.confidence ?? 0);
        // Mid-confidence guess: re-display the same notification with the guess first (maybeShowFallback checks the row is still open).
        if (cat && res!.confidence >= GUESS_FLOOR) await maybeShowFallback(await t.find(txn.id), this.db, { id: cat.id, name: cat.name });
      } catch (e) { console.error('LLM categorization failed', e); } // transient: existing notification stays, retry next run
    }
    return done;
  }
}

export const categorizationEngine = new CategorizationEngine();
