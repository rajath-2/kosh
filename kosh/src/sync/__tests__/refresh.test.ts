import { makeTestDb } from '@/test/db';
import { refreshAll } from '../refresh';
import { createOwnAccount } from '@/accounts/OwnAccountService';
import OwnAccount from '@/db/models/OwnAccount';

test('pull to refresh re-derives balances from the ledger and runs pending categorization', async () => {
  const db = await makeTestDb();
  const acc = await createOwnAccount({ label: 'Kotak 1234', type: 'bank', openingBalance: 100000 }, db);
  await db.write(() => acc.update(a => { a.currentBalance = 1; })); // drifted/stale value
  const categorize = jest.fn(async () => 0);
  await refreshAll(db, categorize);
  expect((await db.get<OwnAccount>('own_accounts').find(acc.id)).currentBalance).toBe(100000);
  expect(categorize).toHaveBeenCalled();
});

test('a failing step does not stop the others or reject the refresh (the spinner must always stop)', async () => {
  const db = await makeTestDb();
  await expect(refreshAll(db, async () => { throw new Error('model busy'); })).resolves.toBeUndefined();
});
