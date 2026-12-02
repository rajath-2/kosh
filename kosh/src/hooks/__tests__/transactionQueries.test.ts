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

test('transfers query: internal/money_sent rows plus any incoming credit, newest first', async () => {
  const { observeTransfers } = require('../transactionQueries');
  const { db, cats } = await setup(); // three debits in a user category: not transfers
  const key = (k: string) => cats.find(c => c.systemKey === k)!.id;
  await db.write(async () => {
    const mk = (merchant: string, direction: 'debit' | 'credit', categoryId: string, at: number) =>
      db.collections.get<Transaction>('transactions').create(t => {
        t.rawCaptureText = 'x'; t.captureChannel = 'sms'; t.sourcePackage = 'p'; t.amount = 500; t.direction = direction;
        t.merchantRaw = merchant; t.categoryId = categoryId; t.status = 'categorized'; t.occurredAt = new Date(at);
      });
    await mk('sent', 'debit', key('money_sent'), 4000);
    await mk('in', 'credit', cats[0].id, 5000);
  });
  const rows: Transaction[] = await firstValueFrom(observeTransfers(db));
  expect(rows.map(t => t.merchantRaw)).toEqual(['in', 'sent']);
});
