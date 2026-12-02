import { selectBatch, selectUnparsed, isHighConfidence, learnedLookup, CategorizationEngine } from '../CategorizationEngine';
import { makeTestDb } from '@/test/db';
import { CaptureService } from '@/capture/CaptureService';
import Transaction from '@/db/models/Transaction';
import Category from '@/db/models/Category';
import CategoryMerchantMap from '@/db/models/CategoryMerchantMap';
import { categorize, complete, release } from '@/llm/LlamaService';
import { isModelReady } from '@/llm/model';
import notifee from 'react-native-notify-kit';
import { setAiFeatureOn } from '@/llm/aiFeatures';

jest.mock('@/llm/model', () => ({ isModelReady: jest.fn(() => false) }));
jest.mock('@/llm/LlamaService', () => ({ categorize: jest.fn(), complete: jest.fn(), release: jest.fn(async () => {}) }));

const row = (o: any) => ({ status: 'needs_review', amount: 100, merchantRaw: 'M', ...o });

test('selectBatch: parsed pending rows only, max 10', () => {
  const rows = Array.from({ length: 25 }, (_, i) => row({ id: `t${i}`, amount: 100 + i, merchantRaw: i % 2 ? '[unparsed]' : `M${i}` }));
  const batch = selectBatch(rows);
  expect(batch.length).toBe(10); // 13 parsed rows qualify, capped
  expect(batch.every(r => r.merchantRaw !== '[unparsed]' && r.amount > 0)).toBe(true);
  expect(selectUnparsed(rows).length).toBe(10);
});

test('selection excludes linked, attempted, system-categorized and non-pending rows', () => {
  const rows = [
    row({ linkedTransactionId: 'x' }), row({ confidence: 0.4 }), row({ systemKey: 'money_sent' }),
    row({ status: 'categorized' }), row({ systemKey: 'uncategorized' }), row({ confidence: null }),
  ];
  expect(selectBatch(rows).length).toBe(2);
});

test('confidence threshold at 0.75', () => {
  expect(isHighConfidence(0.75)).toBe(true);
  expect(isHighConfidence(0.74)).toBe(false);
});

test('learned lookup is exact on the normalized key', () => {
  const map = [{ merchantKey: 'zomato', categoryId: 'food-cat' }];
  expect(learnedLookup(map, 'ZOMATO')).toBe('food-cat');
  expect(learnedLookup(map, 'zomato_newdelhi_in')).toBeNull();
  expect(learnedLookup([{ merchantKey: '', categoryId: 'x' }], '')).toBeNull();
});

describe('runBatch', () => {
  const mk = async () => {
    const db = await makeTestDb();
    const cats = await db.get<Category>('categories').query().fetch();
    const mkTxn = (o: Partial<{ amount: number; merchantRaw: string }>) => db.write(() => db.get<Transaction>('transactions').create(t => {
      t.rawCaptureText = 'Rs 250 paid'; t.captureChannel = 'sms'; t.sourcePackage = 'p'; t.amount = o.amount ?? 25000;
      t.direction = 'debit'; t.merchantRaw = o.merchantRaw ?? 'ZOMATO'; t.status = 'needs_review'; t.occurredAt = new Date();
    }));
    return { db, cats, food: cats.find(c => c.name === 'Food')!, mkTxn, engine: new CategorizationEngine(db, new CaptureService(db)) };
  };
  beforeEach(() => { jest.clearAllMocks(); (isModelReady as jest.Mock).mockReturnValue(true); });

  test('no-op without a model', async () => {
    (isModelReady as jest.Mock).mockReturnValue(false);
    const { engine, mkTxn } = await mk(); await mkTxn({});
    expect(await engine.runBatch()).toBeNull();
    expect(categorize).not.toHaveBeenCalled();
  });

  test('categorize switched off: the model is not asked to categorize, reading messages still runs', async () => {
    const { db, engine, mkTxn } = await mk(); await mkTxn({});
    const ph = await db.write(() => db.get<Transaction>('transactions').create(t => {
      t.rawCaptureText = 'Paid Rs 99 to Cafe'; t.captureChannel = 'sms'; t.sourcePackage = 'p'; t.amount = 0;
      t.direction = 'debit'; t.merchantRaw = '[unparsed]'; t.status = 'needs_review'; t.occurredAt = new Date();
    }));
    (complete as jest.Mock).mockResolvedValue('{"amount": 99, "merchant": "Cafe", "direction": "debit"}');
    await setAiFeatureOn('categorize', false);
    await engine.runBatch();
    await setAiFeatureOn('categorize', true);
    expect(categorize).not.toHaveBeenCalled();
    expect(complete).toHaveBeenCalled(); // extraction is its own switch
    expect((await db.get<Transaction>('transactions').find(ph.id)).amount).toBe(9900);
  });

  test('reading messages switched off: unparsed captures are left for you, categorization still runs', async () => {
    const { db, engine, mkTxn } = await mk(); await mkTxn({});
    await db.write(() => db.get<Transaction>('transactions').create(t => {
      t.rawCaptureText = 'Paid Rs 99 to Cafe'; t.captureChannel = 'sms'; t.sourcePackage = 'p'; t.amount = 0;
      t.direction = 'debit'; t.merchantRaw = '[unparsed]'; t.status = 'needs_review'; t.occurredAt = new Date();
    }));
    (categorize as jest.Mock).mockResolvedValue({ category: 'Food', confidence: 0.9 });
    await setAiFeatureOn('readMessages', false);
    await engine.runBatch();
    await setAiFeatureOn('readMessages', true);
    expect(complete).not.toHaveBeenCalled();
    expect(categorize).toHaveBeenCalledTimes(1);
  });

  test('high confidence categorizes and learns with source llm', async () => {
    const { db, engine, mkTxn, food } = await mk(); const t = await mkTxn({});
    (categorize as jest.Mock).mockResolvedValue({ category: 'Food', confidence: 0.9 });
    expect(await engine.runBatch()).toBe(1);
    const got = await db.get<Transaction>('transactions').find(t.id);
    expect([got.status, got.categoryId, got.confidence]).toEqual(['categorized', food.id, 0.9]);
    expect((await db.get<CategoryMerchantMap>('category_merchant_map').query().fetch())[0].source).toBe('llm');
    expect(notifee.cancelNotification).toHaveBeenCalledWith(`fallback-${t.id}`);
    expect(release).toHaveBeenCalledTimes(1); // context freed after the batch
  });

  test('guess below GUESS_FLOOR or a throw leaves the existing notification untouched', async () => {
    const { engine, mkTxn } = await mk(); await mkTxn({});
    (categorize as jest.Mock).mockResolvedValue({ category: 'Food', confidence: 0.3 });
    await engine.runBatch();
    await mkTxn({ merchantRaw: 'OTHER' });
    (categorize as jest.Mock).mockRejectedValue(new Error('boom'));
    jest.spyOn(console, 'error').mockImplementation(() => {});
    await engine.runBatch();
    expect(notifee.displayNotification).not.toHaveBeenCalled();
    expect(notifee.cancelNotification).not.toHaveBeenCalled();
  });

  test('a row categorized by the user while the LLM runs is not overwritten', async () => {
    const { db, engine, mkTxn, cats } = await mk(); const t = await mkTxn({});
    const transport = cats.find(c => c.name === 'Transport')!;
    (categorize as jest.Mock).mockImplementation(async () => {
      await new CaptureService(db).applyCategory(t.id, transport.id, 'app');
      return { category: 'Food', confidence: 0.9 };
    });
    await engine.runBatch();
    const got = await db.get<Transaction>('transactions').find(t.id);
    expect([got.categoryId, got.confidence]).toEqual([transport.id, 1.0]);
  });

  test('extraction does not overwrite a row the user filled meanwhile', async () => {
    const { db, engine, mkTxn } = await mk(); const t = await mkTxn({ amount: 0, merchantRaw: '[unparsed]' });
    (complete as jest.Mock).mockImplementation(async () => {
      await new CaptureService(db).updateUnparsed(t.id, { amount: 9900, merchantRaw: 'Typed', direction: 'debit' });
      return '{"amount": 250, "direction": "credit", "merchant": "Chai Point"}';
    });
    await engine.runBatch();
    const got = await db.get<Transaction>('transactions').find(t.id);
    expect([got.amount, got.merchantRaw]).toEqual([9900, 'Typed']);
  });

  test('invented amount is rejected and the failure is marked so it is not re-asked', async () => {
    const { db, engine, mkTxn } = await mk(); const t = await mkTxn({ amount: 0, merchantRaw: '[unparsed]' });
    (complete as jest.Mock).mockResolvedValue('{"amount": 777, "direction": "debit", "merchant": "X"}');
    await engine.runBatch(); await engine.runBatch();
    expect(complete).toHaveBeenCalledTimes(1);
    const svc = new CaptureService(db);
    await svc.updateUnparsed(t.id, { amount: 25000, merchantRaw: 'Typed', direction: 'debit' });
    expect((await db.get<Transaction>('transactions').find(t.id)).confidence).toBeNull(); // marker cleared on fill
  });

  test('at most 10 LLM calls per run in total', async () => {
    const { engine, mkTxn } = await mk();
    for (let i = 0; i < 6; i++) await mkTxn({ amount: 0, merchantRaw: '[unparsed]' });
    for (let i = 0; i < 8; i++) await mkTxn({ merchantRaw: `M${i}` });
    (complete as jest.Mock).mockResolvedValue('nope');
    (categorize as jest.Mock).mockResolvedValue(null);
    await engine.runBatch();
    expect((complete as jest.Mock).mock.calls.length + (categorize as jest.Mock).mock.calls.length).toBe(10);
  });

  test('low confidence keeps raw value, stays needs_review, fallback leads with the guess, not re-asked', async () => {
    const { db, engine, mkTxn, food } = await mk(); const t = await mkTxn({});
    (categorize as jest.Mock).mockResolvedValue({ category: 'Food', confidence: 0.5 });
    expect(await engine.runBatch()).toBe(0);
    const got = await db.get<Transaction>('transactions').find(t.id);
    expect([got.status, got.confidence]).toEqual(['needs_review', 0.5]);
    const titles = (notifee.displayNotification as jest.Mock).mock.calls[0][0].android.actions.map((a: any) => a.pressAction.id);
    expect(titles[0]).toBe(`cat:${food.id}`);
    await engine.runBatch();
    expect(categorize).toHaveBeenCalledTimes(1);
  });

  test('learned merchant skips the LLM and keeps map provenance', async () => {
    const { db, engine, mkTxn, food } = await mk(); const t = await mkTxn({});
    await db.write(() => db.get<CategoryMerchantMap>('category_merchant_map').create(m => { m.merchantKey = 'zomato'; m.categoryId = food.id; m.source = 'user_correction'; }));
    expect(await engine.runBatch()).toBe(1);
    expect(categorize).not.toHaveBeenCalled();
    expect((await db.get<Transaction>('transactions').find(t.id)).status).toBe('categorized');
    expect((await db.get<CategoryMerchantMap>('category_merchant_map').query().fetch())[0].source).toBe('user_correction');
  });

  test('unparsed capture is extracted then categorized in the same batch', async () => {
    const { db, engine, mkTxn } = await mk(); const t = await mkTxn({ amount: 0, merchantRaw: '[unparsed]' });
    (complete as jest.Mock).mockResolvedValue('{"amount": 250, "direction": "debit", "merchant": "Chai Point"}');
    (categorize as jest.Mock).mockResolvedValue({ category: 'Food', confidence: 0.8 });
    expect(await engine.runBatch()).toBe(1);
    const got = await db.get<Transaction>('transactions').find(t.id);
    expect([got.amount, got.direction, got.merchantRaw, got.status]).toEqual([25000, 'debit', 'Chai Point', 'categorized']);
  });

  test('an unparsed capture extracted as a credit is filed as Money Received, not given a spend category', async () => {
    const { db, engine, mkTxn } = await mk(); const t = await mkTxn({ amount: 0, merchantRaw: '[unparsed]' });
    (complete as jest.Mock).mockResolvedValue('{"amount": 250, "direction": "credit", "merchant": "Chai Point"}');
    (categorize as jest.Mock).mockClear();
    await engine.runBatch();
    const got = await db.get<Transaction>('transactions').find(t.id);
    const received = (await db.get<any>('categories').query().fetch()).find((c: any) => c.systemKey === 'money_received');
    expect([got.direction, got.status, got.categoryId]).toEqual(['credit', 'categorized', received.id]);
    expect(categorize).not.toHaveBeenCalled();
  });

  test('invalid extraction leaves the row unparsed', async () => {
    const { db, engine, mkTxn } = await mk(); const t = await mkTxn({ amount: 0, merchantRaw: '[unparsed]' });
    (complete as jest.Mock).mockResolvedValue('{"amount": -5, "direction": "debit", "merchant": "X"}');
    await engine.runBatch();
    expect((await db.get<Transaction>('transactions').find(t.id)).isUnparsed).toBe(true);
    expect(categorize).not.toHaveBeenCalled();
  });
});

describe('SMS + notification for the same payment', () => {
  test('LLM-filled notification placeholder merges into the parsed SMS row: counted and debited once', async () => {
    jest.clearAllMocks(); (isModelReady as jest.Mock).mockReturnValue(true);
    const { createOwnAccount } = require('@/accounts/OwnAccountService');
    const { monthlySpend } = require('@/totals/totals');
    const { monthKey } = require('@/lib/month');
    const db = await makeTestDb();
    const acc = await createOwnAccount({ label: 'Kotak', type: 'bank', openingBalance: 100000, linkedSourceSmsSender: 'KOTAKB', linkedSourceNotificationPackage: 'com.kotak' }, db);
    const at = Date.now();
    // Parsed SMS debit (no debit template exists yet, so the parsed row is written as ingest would leave it).
    const sms = await db.write(() => db.get<Transaction>('transactions').create(t => {
      t.rawCaptureText = 'Rs 250.00 debited to ZOMATO'; t.captureChannel = 'sms'; t.sourcePackage = 'KOTAKB'; t.amount = 25000;
      t.direction = 'debit'; t.merchantRaw = 'ZOMATO'; t.status = 'needs_review'; t.occurredAt = new Date(at);
      t.accountRef = acc.id; t.accountRefType = 'own_account';
    }));
    const svc = new CaptureService(db);
    const placeholder = (await svc.ingest('notification', 'com.kotak', 'You paid ₹250 to Zomato', at + 60_000))!;
    expect(placeholder.accountRef).toBe(acc.id);
    (complete as jest.Mock).mockResolvedValue('{"amount": 250, "direction": "debit", "merchant": "Zomato"}');
    (categorize as jest.Mock).mockResolvedValue(null);
    await new CategorizationEngine(db, svc).runBatch();

    const rows = await db.get<Transaction>('transactions').query().fetch();
    expect(rows.map(r => r.id)).toEqual([sms.id]);
    expect([rows[0].secondaryCaptureText, rows[0].secondaryCaptureChannel]).toEqual(['You paid ₹250 to Zomato', 'notification']);
    const cats = await db.get<Category>('categories').query().fetch();
    const keys = Object.fromEntries(cats.map(c => [c.id, c.systemKey ?? undefined]));
    expect(monthlySpend(rows, monthKey(new Date(at)), keys)).toBe(25000);
    expect((await db.get<any>('own_accounts').find(acc.id)).currentBalance).toBe(75000);
    expect(notifee.cancelNotification).toHaveBeenCalledWith(`fallback-${placeholder.id}`);
  });

  test('user fill returns the surviving row id', async () => {
    const db = await makeTestDb();
    const at = Date.now();
    const sms = await db.write(() => db.get<Transaction>('transactions').create(t => {
      t.rawCaptureText = 'x'; t.captureChannel = 'sms'; t.sourcePackage = 'S'; t.amount = 9900;
      t.direction = 'debit'; t.merchantRaw = 'Chai Point'; t.status = 'needs_review'; t.occurredAt = new Date(at);
    }));
    const svc = new CaptureService(db);
    const p = (await svc.ingest('notification', 'com.x', 'unreadable', at))!;
    expect(await svc.updateUnparsed(p.id, { amount: 9900, merchantRaw: 'chai point', direction: 'debit' })).toBe(sms.id);
    expect(await db.get('transactions').query().fetchCount()).toBe(1);
  });
});
