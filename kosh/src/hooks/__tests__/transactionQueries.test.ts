import { firstValueFrom, skip } from 'rxjs';
import { makeTestDb } from '@/test/db';
import { observeTransactions, observeCategories } from '../transactionQueries';
import type Transaction from '@/db/models/Transaction';
import type Category from '@/db/models/Category';

async function setup() {
  const db = await makeTestDb();
  const cats = await db.collections.get<Category>('categories').query().fetch();
  const mk = (status: 'needs_review' | 'categorized', merchant: string, at: number) =>
    db.collections.get<Transaction>('transactions').create(t => {
      t.rawCaptureText = 'x'; t.captureChannel = 'notification'; t.sourcePackage = 'p';
      t.amount = 1000; t.direction = 'debit'; t.merchantRaw = merchant;
      t.categoryId = cats[0].id; t.status = status; t.occurredAt = new Date(at);
    });
  let rows: Transaction[] = [];
  await db.write(async () => {
    rows = [await mk('categorized', 'old', 1000), await mk('categorized', 'new', 2000), await mk('needs_review', 'rev', 3000)];
  });
  return { db, cats, rows };
}

test('splits by status, newest first', async () => {
  const { db } = await setup();
  const fed = await firstValueFrom(observeTransactions(db, 'categorized'));
  const rev = await firstValueFrom(observeTransactions(db, 'needs_review'));
  expect(fed.map(t => t.merchantRaw)).toEqual(['new', 'old']);
  expect(rev.map(t => t.merchantRaw)).toEqual(['rev']);
});

test('re-emits on in-place category change', async () => {
  const { db, cats, rows } = await setup();
  const next = firstValueFrom(observeTransactions(db, 'categorized').pipe(skip(1)));
  await db.write(() => rows[1].update(t => { t.categoryId = cats[1].id; }));
  const emitted = await next;
  expect(emitted.find(t => t.id === rows[1].id)!.categoryId).toBe(cats[1].id);
});

test('re-emits on category rename', async () => {
  const { db, cats } = await setup();
  const next = firstValueFrom(observeCategories(db).pipe(skip(1)));
  await db.write(() => cats[0].update(c => { c.name = 'Renamed'; }));
  expect((await next).some(c => c.name === 'Renamed')).toBe(true);
});
