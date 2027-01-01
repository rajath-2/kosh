import { PermissionsAndroid } from 'react-native';
import { requireOptionalNativeModule } from 'expo';
import type { Database } from '@nozbe/watermelondb';
import { database as defaultDatabase } from '@/db';
import type OwnAccount from '@/db/models/OwnAccount';
import type Transaction from '@/db/models/Transaction';
import { linkedSmsSenders } from '@/accounts/OwnAccountService';
import { computeBalance } from '@/accounts/BalanceService';
import { ALLOWED_SMS_SENDERS, isAllowedSmsSender } from './allowlists';
import { captureEntry, exactEntriesOf } from './captureEntry';
import { CaptureService, type ReadSms } from './CaptureService';
import { getSmsScannedAt, isSmsCaptureOn, noteCapture, setSmsScannedAt } from './captureSettings';
import { getDeletedCaptures } from './deletedCaptures';
import { parseLearned, sourceKey } from './learnedTemplates';
import { isNoise } from './NotificationListener';
import { parseForSource } from './parsers';
import { reconcileImports } from './reconcile';
import { redact } from './redact';

export type InboxSms = { sender: string; body: string; date: number };
type ReadInbox = (since: number, senders: string[]) => Promise<InboxSms[]>;

const DAY_MS = 24 * 60 * 60 * 1000;
const OVERLAP_MS = 60 * 60 * 1000; // re-read a little: messages already recorded are recognised, a missed one is not lost
/** Of old messages Kosh can't read, only this many are added to fill in: each teaches its shape, and a re-import reads the rest. */
export const MAX_UNREAD = 5;

type Native = { read(since: number, senders: string[]): Promise<InboxSms[]>; moneySenders(since: number): Promise<string[]> };
async function nativeInbox(): Promise<Native | null> {
  return (await PermissionsAndroid.check(PermissionsAndroid.PERMISSIONS.READ_SMS)) ? requireOptionalNativeModule<Native>('SmsInbox') : null;
}
const readInbox: ReadInbox = async (since, senders) => (await nativeInbox())?.read(since, senders) ?? [];

/** Names of business senders with debit/credit messages in the last year, for the user to pick their bank from. No message text is read. */
export async function findBankSenders(): Promise<string[]> {
  const found = await (await nativeInbox())?.moneySenders(Date.now() - 365 * DAY_MS) ?? [];
  return [...new Set(found.map(s => sourceKey('sms', s)))];
}

/**
 * From now on rows older than the account count as already inside its opening balance, so importing last month's spending
 * doesn't lower today's balance. Older rows it already had stay counted, by folding them into the opening balance.
 */
export async function anchorOpeningBalances(db: Database): Promise<void> {
  const accounts = (await db.get<OwnAccount>('own_accounts').query().fetch()).filter(a => !a.openingAt);
  if (!accounts.length) return;
  const txns = await db.get<Transaction>('transactions').query().fetch();
  await db.write(() => db.batch(...accounts.map(a => a.prepareUpdate(x => {
    const older = computeBalance(txns.filter(t => t.accountRef === a.id && t.occurredAt < a.createdAt));
    x.openingAt = a.createdAt;
    if (older) x.openingBalance = (a.openingBalance ?? 0) + older;
  }))));
}

let running: Promise<unknown> = Promise.resolve();

/**
 * Records bank SMS already in the inbox since `since`. Safe to repeat: a message already behind a transaction, or behind one
 * the user deleted, is skipped even if that transaction was edited. `toFill` were added for the user to fill in;
 * `unread` counts messages Kosh couldn't read and left out.
 */
export function importSms(since: number, maxUnread = MAX_UNREAD, db: Database = defaultDatabase, read: ReadInbox = readInbox): Promise<{ added: number; toFill: number; unread: number }> {
  const run = running.catch(() => {}).then(async () => {
    const linked = await linkedSmsSenders(db);
    const messages = (await read(since, [...ALLOWED_SMS_SENDERS, ...linked])).filter(m => isAllowedSmsSender(m.sender, linked) && m.body && !isNoise(m.body));
    if (!messages.length) return { added: 0, toFill: 0, unread: 0 };
    await noteCapture('sms', messages[messages.length - 1].date);
    const known = new Map<string, number>(); // counted, not just present: two identical card payments are two messages
    const rows = await db.get<Transaction>('transactions').query().fetch();
    for (const e of [...rows.flatMap(exactEntriesOf), ...(await getDeletedCaptures())]) known.set(e, (known.get(e) ?? 0) + 1);
    const fresh = messages.filter(m => {
      const e = captureEntry('sms', m.sender, redact(m.body)), n = known.get(e) ?? 0;
      if (n) known.set(e, n - 1);
      return !n;
    });
    if (!fresh.length) return { added: 0, toFill: 0, unread: 0 };
    await anchorOpeningBalances(db);
    const readable: ReadSms[] = [], unknown: InboxSms[] = [];
    for (const m of fresh) {
      const parsed = parseForSource(m.sender, m.body, m.date) ?? await parseLearned(db, 'sms', m.sender, redact(m.body), m.date);
      if (parsed) readable.push({ ...m, parsed }); else unknown.push(m);
    }
    const toFill = maxUnread ? unknown.slice(-maxUnread) : [];
    const svc = new CaptureService(db);
    const noAccount = rows.filter(t => !t.accountRef);
    const added = await svc.ingestMany(readable);
    let filled = 0;
    for (const m of toFill) if (await svc.ingest('sms', m.sender, m.body, m.date, true)) filled++;
    const merged = await reconcileImports(db, new Set(noAccount.filter(t => t.accountRef).map(t => t.id)));
    await svc.finishQuiet();
    return { added: Math.max(0, added - merged), toFill: filled, unread: unknown.length - toFill.length };
  });
  running = run;
  return run;
}

/** Imports the last `days` of bank SMS because the user asked for it. */
export async function importPastSms(days: number, db: Database = defaultDatabase, read: ReadInbox = readInbox) {
  const now = Date.now();
  const result = await importSms(now - days * DAY_MS, MAX_UNREAD, db, read);
  await setSmsScannedAt(now);
  return result;
}

/** On opening the app: records bank SMS that arrived while Android kept Kosh from running. The first run only sets the starting point. */
export async function catchUpSms(db: Database = defaultDatabase, read: ReadInbox = readInbox): Promise<void> {
  if (!(await isSmsCaptureOn())) return;
  const now = Date.now(), last = await getSmsScannedAt();
  if (last) await importSms(last - OVERLAP_MS, Infinity, db, read);
  await setSmsScannedAt(now);
}
