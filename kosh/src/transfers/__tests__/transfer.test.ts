import { tryDirectMatch } from '../directMatch';
import { findPair } from '../PairMatcher';
import { markAsTransfer, runPairMatching, systemCategoryId, unmarkTransfer } from '../TransferService';
import { CaptureService } from '@/capture/CaptureService';
import { createOwnAccount } from '@/accounts/OwnAccountService';
import { makeTestDb } from '@/test/db';
import type Transaction from '@/db/models/Transaction';
import notifee from 'react-native-notify-kit';

const ownAccounts = [
  { id: 'a1', upiVpa: 'me@okhdfcbank', accountTail: '1234' },
  { id: 'a2', upiVpa: 'me2@okaxis', accountTail: '4321' },
];

test('debit to own VPA is internal transfer', () => {
  expect(tryDirectMatch({ amount: 500000, direction: 'debit', merchantRaw: 'me@okhdfcbank', timestamp: 0 }, ownAccounts)?.category).toBe('internal_transfer');
});
test('debit with counterparty account tail of own account is internal transfer', () => {
  expect(tryDirectMatch({ amount: 1, direction: 'debit', merchantRaw: 'x', counterpartyAccountTail: '4321', timestamp: 0 }, ownAccounts)).not.toBeNull();
});
test('credit with sender VPA matching own account is internal transfer', () => {
  expect(tryDirectMatch({ amount: 500000, direction: 'credit', merchantRaw: 'me2@okaxis', senderVpa: 'me2@okaxis', timestamp: 0 }, ownAccounts)?.category).toBe('internal_transfer');
});
test('credit with NO sender identity returns null (BOB case)', () => {
  expect(tryDirectMatch({ amount: 600000, direction: 'credit', merchantRaw: '', timestamp: 0 }, ownAccounts)).toBeNull();
});

const row = (o: any) => ({ amount: 10000, accountRefType: 'own_account', linkedTransactionId: null, ...o });
test('pair matching links debit+credit across different own accounts', () => {
  const txns = [
    row({ id: 't1', direction: 'debit', accountRef: 'a1', occurredAt: 1000 }),
    row({ id: 't2', direction: 'credit', accountRef: 'a2', occurredAt: 61_000 }),
    row({ id: 't3', direction: 'credit', accountRef: 'a1', occurredAt: 121_000 }),
  ];
  expect(findPair(txns, 300_000)).toEqual({ debitId: 't1', creditId: 't2' });
});
test('same-account pair is NOT matched', () => {
  expect(findPair([row({ id: 't1', direction: 'debit', accountRef: 'a1', occurredAt: 1000 }), row({ id: 't2', direction: 'credit', accountRef: 'a1', occurredAt: 61_000 })], 300_000)).toBeNull();
});
test('already-linked transactions never re-pair', () => {
  expect(findPair([row({ id: 't1', direction: 'debit', accountRef: 'a1', linkedTransactionId: 't9', occurredAt: 1000 }), row({ id: 't2', direction: 'credit', accountRef: 'a2', occurredAt: 61_000 })], 300_000)).toBeNull();
});

test('ingest: direct match categorizes internal_transfer, leaves account_ref to attribution', async () => {
  const db = await makeTestDb();
  const kotak = await createOwnAccount({ label: 'Kotak', type: 'bank', accountTail: '4321', linkedSourceSmsSender: 'KOTAKB' }, db);
  await createOwnAccount({ label: 'BoB', type: 'bank', accountTail: '1234', upiVpa: 'me@okbob', linkedSourceSmsSender: 'BOBSMS' }, db);
  const t = await new CaptureService(db).ingest('sms', 'AD-KOTAKB-S', 'Received Rs.100.00 in your Kotak Bank AC X4321 from me@okbob on 01-01-26.UPI Ref:123456789012.', Date.now());
  const fresh = await db.get<Transaction>('transactions').find(t!.id);
  expect(fresh.categoryId).toBe(await systemCategoryId('internal_transfer', db));
  expect(fresh.status).toBe('categorized');
  expect(fresh.linkedTransactionId).toBeNull();
  expect(fresh.accountRef).toBe(kotak.id); // attribution = the Kotak account the SMS came from, not the matched BoB
});

test('ingest + manual fill: debit on one account + credit on another get linked and categorized', async () => {
  const db = await makeTestDb();
  const a1 = await createOwnAccount({ label: 'Kotak', type: 'bank', linkedSourceSmsSender: 'KOTAKB' }, db);
  const a2 = await createOwnAccount({ label: 'BoB', type: 'bank', linkedSourceSmsSender: 'BOBSMS' }, db);
  const svc = new CaptureService(db);
  const c = await svc.ingest('sms', 'BOBSMS', 'Dear BOB UPI User: Your account is credited with INR 100.00 on 2026-08-02 08:22:01 PM by UPI Ref No 100000000002; AvlBal: Rs1234.56 - BOB', Date.now());
  // No Kotak debit template yet: the debit arrives as an unparsed placeholder, then manual fill re-runs pair matching.
  const d = await svc.ingest('sms', 'AD-KOTAKB-S', 'unparseable', c!.occurredAt.getTime() + 60_000);
  await svc.updateUnparsed(d!.id, { amount: 10000, merchantRaw: 'zed', direction: 'debit' });
  const txns = db.get<Transaction>('transactions');
  const [fd, fc] = [await txns.find(d!.id), await txns.find(c!.id)];
  const internal = await systemCategoryId('internal_transfer', db);
  expect(fd.accountRef).toBe(a1.id); // account_ref untouched by transfer logic
  expect(fc.accountRef).toBe(a2.id);
  expect(fd.linkedTransactionId).toBe(fc.id);
  expect(fc.linkedTransactionId).toBe(fd.id);
  expect(fd.categoryId).toBe(internal);
  expect(fc.status).toBe('categorized');
  await runPairMatching(db); // idempotent
  expect((await txns.find(d!.id)).linkedTransactionId).toBe(fc.id);  // M4: linked rows no longer need their fallback notification
  expect(notifee.cancelNotification).toHaveBeenCalledWith(`fallback-${fd.id}`);
  expect(notifee.cancelNotification).toHaveBeenCalledWith(`fallback-${fc.id}`);
  // M5: a linked row can't be recategorized
  const food = (await db.get<any>('categories').query().fetch()).find((x: any) => x.name === 'Food');
  expect(await svc.applyCategory(fd.id, food.id, 'app')).toBe(false);
  expect((await txns.find(d!.id)).categoryId).toBe(internal);
});

test('VPA match is exact and case-insensitive, not substring', () => {
  const d = (m: string) => ({ amount: 1, direction: 'debit' as const, merchantRaw: m, timestamp: 0 });
  expect(tryDirectMatch(d('acme@okhdfcbank'), ownAccounts)).toBeNull();
  expect(tryDirectMatch(d(' ME@OkHdfcBank '), ownAccounts)).not.toBeNull();
});

test('a row never direct-matches its own source account', () => {
  expect(tryDirectMatch({ amount: 1, direction: 'debit', merchantRaw: 'me@okhdfcbank', timestamp: 0 }, ownAccounts, 'a1')).toBeNull();
});

describe.each([['debit first'], ['credit first']])('direct-matched leg still pairs with the other leg (%s)', order => {
  test('both rows internal_transfer and linked', async () => {
    const db = await makeTestDb();
    await createOwnAccount({ label: 'Kotak', type: 'bank', accountTail: '4321', linkedSourceSmsSender: 'KOTAKB' }, db);
    await createOwnAccount({ label: 'BoB', type: 'bank', upiVpa: 'me@okbob', linkedSourceSmsSender: 'BOBSMS' }, db);
    const svc = new CaptureService(db);
    const kotakCredit = () => svc.ingest('sms', 'AD-KOTAKB-S', 'Received Rs.100.00 in your Kotak Bank AC X4321 from me@okbob on 01-01-26.UPI Ref:123456789012.', Date.now());
    const bobDebit = (ts: number) => svc.ingest('sms', 'BOBSMS', 'unparseable', ts);
    // Kotak credit is direct-matched (sender = own BoB VPA); BoB leg arrives as manual-filled debit.
    // Kotak parser stamps midnight, so read its occurredAt to place the BoB leg inside the window.
    let k, b;
    if (order === 'credit first') { k = await kotakCredit(); b = await bobDebit(k!.occurredAt.getTime() + 60_000); }
    else { b = await bobDebit(new Date(2026, 0, 1).getTime() + 60_000); k = await kotakCredit(); }
    if (order === 'credit first') await svc.updateUnparsed(b!.id, { amount: 10000, merchantRaw: 'x', direction: 'debit' });
    else { await svc.updateUnparsed(b!.id, { amount: 10000, merchantRaw: 'x', direction: 'debit' }); await runPairMatching(db); }
    const txns = db.get<Transaction>('transactions');
    const [fk, fb] = [await txns.find(k!.id), await txns.find(b!.id)];
    const internal = await systemCategoryId('internal_transfer', db);
    expect([fk.categoryId, fb.categoryId]).toEqual([internal, internal]);
    expect(fk.linkedTransactionId).toBe(fb.id);
    expect(fb.linkedTransactionId).toBe(fk.id);
  });
});

test('concurrent pair matching never double-links', async () => {
  const db = await makeTestDb();
  const a1 = await createOwnAccount({ label: 'A', type: 'bank', linkedSourceSmsSender: 'KOTAKB' }, db);
  const a2 = await createOwnAccount({ label: 'B', type: 'bank', linkedSourceSmsSender: 'BOBSMS' }, db);
  const internal = await systemCategoryId('internal_transfer', db);
  const txns = db.get<Transaction>('transactions');
  const mk = (ref: string, direction: 'debit' | 'credit', ms: number) => txns.create(t => {
    t.rawCaptureText = ''; t.captureChannel = 'sms'; t.sourcePackage = 's'; t.amount = 5000; t.direction = direction;
    t.merchantRaw = 'm'; t.status = 'needs_review'; t.occurredAt = new Date(ms); t.accountRef = ref; t.accountRefType = 'own_account';
  });
  const [d, c1, c2] = await db.write(async () => [await mk(a1.id, 'debit', 1000), await mk(a2.id, 'credit', 2000), await mk(a2.id, 'credit', 3000)]);
  await Promise.all([runPairMatching(db), runPairMatching(db)]);
  const [fd, f1, f2] = [await txns.find(d.id), await txns.find(c1.id), await txns.find(c2.id)];
  expect(fd.linkedTransactionId).toBe(c1.id);
  expect(f1.linkedTransactionId).toBe(d.id);
  expect(f2.linkedTransactionId).toBeNull();
  expect(f2.status).toBe('needs_review');
});

test('manual mark links a delayed other leg already categorized as Other; unmark unlinks both', async () => {
  const db = await makeTestDb();
  const a1 = await createOwnAccount({ label: 'A', type: 'bank', linkedSourceSmsSender: 'KOTAKB' }, db);
  const a2 = await createOwnAccount({ label: 'B', type: 'bank', linkedSourceSmsSender: 'BOBSMS' }, db);
  const [internal, uncat] = [await systemCategoryId('internal_transfer', db), await systemCategoryId('uncategorized', db)];
  const other = (await db.get<any>('categories').query().fetch()).find((x: any) => !x.systemKey)!.id;
  const txns = db.get<Transaction>('transactions');
  const hour = 60 * 60 * 1000;
  const mk = (ref: string, direction: 'debit' | 'credit', ms: number, amount = 5000) => txns.create(t => {
    t.rawCaptureText = ''; t.captureChannel = 'sms'; t.sourcePackage = 's'; t.amount = amount; t.direction = direction; t.categoryId = other;
    t.merchantRaw = 'm'; t.status = 'categorized'; t.occurredAt = new Date(ms); t.accountRef = ref; t.accountRefType = 'own_account';
  });
  const [d, c, far, sameAcct, wrongAmt] = await db.write(async () => [
    await mk(a1.id, 'debit', 0), await mk(a2.id, 'credit', 3 * hour), await mk(a2.id, 'credit', 5 * 24 * hour),
    await mk(a1.id, 'credit', hour), await mk(a2.id, 'credit', hour, 4000),
  ]);
  await runPairMatching(db);
  expect((await txns.find(d.id)).linkedTransactionId).toBeNull(); // 3h apart: auto-pairing misses it

  expect(await markAsTransfer(d.id, db)).toBe('paired');
  const [fd, fc] = [await txns.find(d.id), await txns.find(c.id)];
  expect([fd.linkedTransactionId, fc.linkedTransactionId]).toEqual([c.id, d.id]);
  expect([fd.categoryId, fc.categoryId]).toEqual([internal, internal]);
  for (const x of [far, sameAcct, wrongAmt]) expect((await txns.find(x.id)).linkedTransactionId).toBeNull();
  expect(await markAsTransfer(d.id, db)).toBeNull(); // already linked

  await unmarkTransfer(c.id, db);
  expect(await txns.find(d.id)).toMatchObject({ linkedTransactionId: null, categoryId: uncat, status: 'needs_review' });
  expect(await txns.find(c.id)).toMatchObject({ linkedTransactionId: null, categoryId: await systemCategoryId('money_received', db), status: 'categorized' });

  expect(await markAsTransfer(far.id, db)).toBe('single'); // no counterpart within 3 days
  expect((await txns.find(far.id)).categoryId).toBe(internal);
});

test('a leg first seen as an unattributed notification still pairs once its bank SMS merges in', async () => {
  const db = await makeTestDb();
  const kotak = await createOwnAccount({ label: 'Kotak', type: 'bank', linkedSourceSmsSender: 'KOTAK' }, db);
  await createOwnAccount({ label: 'BoB', type: 'bank', linkedSourceSmsSender: 'BOB' }, db);
  const svc = new CaptureService(db);
  const T = new Date(2026, 7, 2, 20, 22, 1).getTime();
  const debit = 'Sent Rs.100.00 from Kotak Bank AC X4321 to RAJ on 02-08-26.UPI Ref 222222222222';
  // Notification (no account link) -> other bank's credit SMS -> this bank's debit SMS merges into the notification row.
  const d = await svc.ingest('notification', 'KOTAKB', debit, T);
  const c = await svc.ingest('sms', 'BOBSMS', 'Dear BOB UPI User: Your account is credited with INR 100.00 on 2026-08-02 08:22:01 PM by UPI Ref No 100000000002; AvlBal: Rs1234.56 - BOB', T + 20_000);
  expect(await svc.ingest('sms', 'JD-KOTAKB-S', debit, T + 40_000)).toBeNull(); // merged
  const txns = db.get<Transaction>('transactions');
  const [fd, fc] = [await txns.find(d!.id), await txns.find(c!.id)];
  expect(fd.accountRef).toBe(kotak.id);
  expect([fd.linkedTransactionId, fc.linkedTransactionId]).toEqual([fc.id, fd.id]);
  expect(fd.categoryId).toBe(await systemCategoryId('internal_transfer', db));
});

test('a credit filed as Money Received still pairs when its debit leg arrives later', async () => {
  const db = await makeTestDb();
  const a1 = await createOwnAccount({ label: 'A', type: 'bank', linkedSourceSmsSender: 'X1' }, db);
  const a2 = await createOwnAccount({ label: 'B', type: 'bank', linkedSourceSmsSender: 'X2' }, db);
  const [internal, received, uncat] = [await systemCategoryId('internal_transfer', db), await systemCategoryId('money_received', db), await systemCategoryId('uncategorized', db)];
  const txns = db.get<Transaction>('transactions');
  const mk = (ref: string, direction: 'debit' | 'credit', categoryId: string, status: string) => txns.create(t => {
    t.rawCaptureText = ''; t.captureChannel = 'sms'; t.sourcePackage = 's'; t.amount = 5000; t.direction = direction; t.categoryId = categoryId;
    t.merchantRaw = 'm'; t.status = status as any; t.occurredAt = new Date(1000); t.accountRef = ref; t.accountRefType = 'own_account';
  });
  const [c, d] = await db.write(async () => [await mk(a2.id, 'credit', received, 'categorized'), await mk(a1.id, 'debit', uncat, 'needs_review')]);
  await runPairMatching(db);
  expect([(await txns.find(c.id)).categoryId, (await txns.find(d.id)).categoryId]).toEqual([internal, internal]);
});
