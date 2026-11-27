import { shouldShowFallback, rankTopCategories, parseActionId, fallbackChoices } from '../fallbackLogic';
import { onActionPress } from '../notificationHandler';
import { makeTestDb } from '@/test/db';
import { CaptureService } from '@/capture/CaptureService';
import Category from '@/db/models/Category';
import Transaction from '@/db/models/Transaction';

test('parsed needs_review fires; placeholder, zero amount and categorized do not', () => {
  expect(shouldShowFallback({ status: 'needs_review', amount: 45000, merchantRaw: 'ZOMATO' })).toBe(true);
  expect(shouldShowFallback({ status: 'needs_review', amount: 0, merchantRaw: '[unparsed]' })).toBe(false);
  expect(shouldShowFallback({ status: 'needs_review', amount: 100, merchantRaw: '[unparsed]' })).toBe(false);
  expect(shouldShowFallback({ status: 'categorized', amount: 45000, merchantRaw: 'ZOMATO' })).toBe(false);
});

test('ranking: used desc, cold-start fill, system never offered', () => {
  const cats = [
    { id: 'f', name: 'Food', systemKey: null }, { id: 't', name: 'Transport', systemKey: null },
    { id: 'o', name: 'Other', systemKey: null }, { id: 's', name: 'Settlement', systemKey: 'settlement' },
  ];
  expect(rankTopCategories(cats, ['t', 't', 's', 's', 's', 'f']).map(c => c.id)).toEqual(['t', 'f']);
  expect(rankTopCategories(cats, ['t']).map(c => c.id)).toEqual(['t', 'f']);
  expect(rankTopCategories(cats, []).map(c => c.id)).toEqual(['f', 'o']);
});

test('parseActionId', () => {
  expect(parseActionId('cat:abc')).toEqual({ kind: 'category', categoryId: 'abc' });
  expect(parseActionId('custom')).toEqual({ kind: 'custom' });
  expect(parseActionId('cat:')).toBeNull();
  expect(parseActionId('default')).toBeNull();
});

describe('onActionPress write path', () => {
  async function setup() {
    const db = await makeTestDb();
    const txn = await db.write(() => db.collections.get<Transaction>('transactions').create(t => {
      t.rawCaptureText = 'x'; t.captureChannel = 'notification'; t.sourcePackage = 'p'; t.amount = 45000;
      t.direction = 'debit'; t.merchantRaw = 'ZOMATO'; t.status = 'needs_review'; t.occurredAt = new Date();
    }));
    const cats = await db.collections.get<Category>('categories').query().fetch();
    return { db, txn, food: cats.find(c => c.name === 'Food')!, settlement: cats.find(c => c.systemKey === 'settlement')! };
  }

  test('category button categorizes', async () => {
    const { db, txn, food } = await setup();
    expect(await onActionPress(db, txn.id, `cat:${food.id}`)).toBe('applied');
    await expect(db.collections.get<Transaction>('transactions').find(txn.id)).resolves.toMatchObject({ status: 'categorized', categoryId: food.id });
  });

  test('stale press after in-app categorization changes nothing', async () => {
    const { db, txn, food } = await setup();
    const cats = await db.collections.get<Category>('categories').query().fetch();
    const transport = cats.find(c => c.name === 'Transport')!;
    await new CaptureService(db).applyCategory(txn.id, transport.id, 'app');
    const mapBefore = await db.collections.get('category_merchant_map').query().fetchCount();
    expect(await onActionPress(db, txn.id, `cat:${food.id}`)).toBe('stale');
    expect(await onActionPress(db, txn.id, 'custom', 'Brand New')).toBe('stale');
    expect(txn.categoryId).toBe(transport.id);
    expect(await db.collections.get('category_merchant_map').query().fetchCount()).toBe(mapBefore);
    expect(await db.collections.get<Category>('categories').query().fetchCount()).toBe(cats.length);
  });

  test('deleted category id is stale', async () => {
    const { db, txn } = await setup();
    expect(await onActionPress(db, txn.id, 'cat:gone')).toBe('stale');
    expect(txn.status).toBe('needs_review');
  });

  test('typed name: empty invalid; case-insensitive match; system name not applied; unknown creates', async () => {
    const { db, txn, food, settlement } = await setup();
    expect(await onActionPress(db, txn.id, 'custom', '   ')).toBe('invalid');
    expect(txn.status).toBe('needs_review');
    expect(await onActionPress(db, txn.id, 'custom', '  fOOd ')).toBe('applied');
    expect(txn.categoryId).toBe(food.id);

    const s2 = await setup();
    expect(await onActionPress(s2.db, s2.txn.id, 'custom', s2.settlement.name)).toBe('applied');
    expect(s2.txn.categoryId).not.toBe(s2.settlement.id);

    const s3 = await setup();
    expect(await onActionPress(s3.db, s3.txn.id, 'custom', ' Pets ')).toBe('applied');
    const created = await s3.db.collections.get<Category>('categories').find(s3.txn.categoryId);
    expect(created).toMatchObject({ name: 'Pets', systemKey: null });
  });

  test('ingest of an unparsed capture still resolves (no fallback fired)', async () => {
    const db = await makeTestDb();
    const svc = new CaptureService(db);
    await expect(svc.ingest('notification', 'unknown.pkg', 'garbage', Date.now())).resolves.toBeTruthy();
  });
});

test('fallbackChoices puts the LLM guess first, no duplicates, max 2', () => {
  const [a, b, c] = ['a', 'b', 'c'].map(x => ({ id: x, name: x }));
  expect(fallbackChoices(c, [a, b])).toEqual([c, a]);
  expect(fallbackChoices(a, [a, b])).toEqual([a, b]);
  expect(fallbackChoices(null, [a, b])).toEqual([a, b]);
});
