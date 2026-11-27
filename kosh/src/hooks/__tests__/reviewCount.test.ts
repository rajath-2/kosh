import { makeTestDb } from '@/test/db';
import { observeNeedsReviewCount } from '../transactionQueries';
import Transaction from '@/db/models/Transaction';

// Capture inserts a row as needs_review and transfer pairing categorizes it within milliseconds. The Home badge
// must follow the second change too (a throttled count kept "2 need review" for rows that no longer did).
test('needs-review count follows a row categorized right after it was captured', async () => {
  const db = await makeTestDb();
  const counts: number[] = [];
  const sub = observeNeedsReviewCount(db).subscribe(n => counts.push(n));
  const cat = (await db.get<any>('categories').query().fetch())[0];
  await new Promise(r => setTimeout(r, 400)); // Home has been open a while when a capture arrives
  let row!: Transaction;
  await db.write(async () => {
    row = await db.get<Transaction>('transactions').create(t => {
      t.rawCaptureText = 'x'; t.captureChannel = 'sms'; t.sourcePackage = 'S'; t.amount = 100; t.direction = 'debit';
      t.merchantRaw = 'm'; t.categoryId = cat.id; t.status = 'needs_review'; t.occurredAt = new Date();
    });
  });
  await db.write(async () => { await row.update(t => { t.status = 'categorized'; }); });
  await new Promise(r => setTimeout(r, 600));
  sub.unsubscribe();
  expect(counts).toContain(1);                  // saw the capture
  expect(counts[counts.length - 1]).toBe(0);    // and its categorization
});
