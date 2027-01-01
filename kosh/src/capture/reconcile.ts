import { Q, type Database, type Model } from '@nozbe/watermelondb';
import { database as defaultDatabase } from '@/db';
import type Category from '@/db/models/Category';
import type OwnAccount from '@/db/models/OwnAccount';
import type Transaction from '@/db/models/Transaction';
import { BALANCE_ADJUSTMENT } from '@/accounts/OwnAccountService';
import { cancelFallback } from '@/notifications/FallbackNotifier';
import { COUNTED, SPLIT, entriesOf, exactEntriesOf } from './captureEntry';
import { merchantSimilarity, namesConflict, namesIncomparable, type MergedGuess } from './dedup';

const MIN_MS = 60 * 1000, HOUR_MS = 60 * MIN_MS;
const LATE_SMS_MS = 6 * HOUR_MS; // how long after an app's notification its bank SMS can still arrive
/** When 1.2.0 came out: the first version that imported old SMS, and did it without the checks here. */
const FIRST_IMPORTS = Date.parse('2026-12-24T20:50:00Z');

const time = (t: Transaction) => t.occurredAt.getTime();
const sameDay = (a: Transaction, b: Transaction) => a.occurredAt.toDateString() === b.occurredAt.toDateString();
/** Some bank SMS carry only a date; such a row sits at midnight. */
const dateOnly = (t: Transaction) => t.occurredAt.getHours() + t.occurredAt.getMinutes() + t.occurredAt.getSeconds() + t.occurredAt.getMilliseconds() === 0;
const signed = (t: Transaction) => (t.direction === 'credit' ? t.amount : -t.amount);
const hasSms = (t: Transaction) => t.captureChannel === 'sms' || t.secondaryCaptureChannel === 'sms' || entriesOf(t).some(e => e.startsWith('sms:'));

/** Added from an SMS well after the payment (import or catch-up), not as it happened. */
function isImported(t: Transaction): boolean {
  const late = t.createdAt.getTime() - time(t);
  return t.captureChannel === 'sms' && late > (dateOnly(t) ? 26 * HOUR_MS : 10 * MIN_MS);
}

/** `old` (typed in, or from an app notification) and the imported `sms` are the same payment. */
function isCopy(old: Transaction, sms: Transaction): boolean {
  if (old.amount !== sms.amount || old.direction !== sms.direction || old.createdAt >= sms.createdAt || hasSms(old)) return false;
  if (old.upiRefNo && sms.upiRefNo) return old.upiRefNo === sms.upiRefNo;
  if (old.captureChannel === 'manual_entry') { // without an account it was cash, which no bank SMS is about
    return old.sourcePackage === 'manual_entry' && old.rawCaptureText !== BALANCE_ADJUSTMENT && !!old.accountRef && old.accountRef === sms.accountRef && sameDay(old, sms);
  }
  if (old.captureChannel !== 'notification' || entriesOf(sms).some(e => e.startsWith('notification:'))) return false;
  if (old.accountRef && sms.accountRef && old.accountRef !== sms.accountRef) return false;
  if (!(dateOnly(sms) ? sameDay(old, sms) : Math.abs(time(old) - time(sms)) <= LATE_SMS_MS)) return false;
  return namesIncomparable(old.merchantRaw, sms.merchantRaw) ? !namesConflict(old.merchantRaw, sms.merchantRaw) : merchantSimilarity(old.merchantRaw, sms.merchantRaw) >= 0.5;
}

/** Closest in time first, each entry used once: two equal payments on one day need two entries to match. */
function findCopies(rows: Transaction[]): Map<Transaction, Transaction> {
  const byAmount = new Map<string, Transaction[]>();
  for (const t of rows) if (t.amount > 0 && !hasSms(t)) byAmount.set(`${t.amount}|${t.direction}`, [...(byAmount.get(`${t.amount}|${t.direction}`) ?? []), t]);
  const pairs = rows.filter(t => t.amount > 0 && isImported(t) && !t.billSplitId && !t.repayment && !entriesOf(t).includes(SPLIT))
    .flatMap(sms => (byAmount.get(`${sms.amount}|${sms.direction}`) ?? []).filter(old => isCopy(old, sms)).map(old => ({ sms, old, gap: Math.abs(time(old) - time(sms)) })))
    .sort((a, b) => a.gap - b.gap);
  const copies = new Map<Transaction, Transaction>(), used = new Set<Transaction>();
  for (const { sms, old } of pairs) if (!copies.has(sms) && !used.has(old)) { copies.set(sms, old); used.add(old); }
  return copies;
}

/**
 * Stops old SMS from counting money twice; run after they are added, and on launch to repair what 1.2.0 imported.
 * 1. An imported SMS of a payment already typed in or known from an app notification is merged into that entry.
 * 2. "Update balance" states what the account held then, so it already covered payments Kosh had missed: when one is added
 *    later, the adjustment shrinks by it and the stated balance stays true.
 * `gained`: rows this import gave an account, so they newly count in its balance. Repeating it changes nothing.
 * Returns how many imported rows were merged away.
 */
export async function reconcileImports(db: Database = defaultDatabase, gained: ReadonlySet<string> = new Set()): Promise<number> {
  const closed: string[] = [];
  const merged = await db.write(async () => {
    const rows = await db.get<Transaction>('transactions').query(Q.sortBy('occurred_at', Q.asc)).fetch();
    if (!rows.some(t => isImported(t)) && !gained.size) return 0;
    const accounts = await db.get<OwnAccount>('own_accounts').query().fetch();
    const system = Object.fromEntries((await db.get<Category>('categories').query().fetch()).filter(c => c.systemKey).map(c => [c.systemKey!, c.id]));
    const byId = new Map(rows.map(t => [t.id, t]));
    const changes = new Map<Transaction, ((t: Transaction) => void)[]>();
    const change = (t: Transaction, fn: (t: Transaction) => void) => changes.set(t, [...(changes.get(t) ?? []), fn]);

    const copies = findCopies(rows);
    const newlyCounted = new Set(gained);
    for (const [sms, old] of copies) {
      const took = { ref: !old.upiRefNo && !!sms.upiRefNo, name: !old.merchantRaw.trim() && !!sms.merchantRaw.trim(), account: !old.accountRef && !!sms.accountRef };
      if (took.account) newlyCounted.add(old.id);
      const entries = exactEntriesOf(sms).filter(e => e !== COUNTED);
      const guess: MergedGuess = {
        channel: 'sms', source: sms.sourcePackage, text: sms.rawCaptureText, entries, amount: sms.amount, direction: sms.direction, merchantRaw: sms.merchantRaw,
        upiRefNo: sms.upiRefNo, occurredAt: time(sms), account: sms.accountRef, names: [old.merchantRaw, sms.merchantRaw], took,
      };
      const sameRef = !!old.upiRefNo && old.upiRefNo === sms.upiRefNo;
      change(old, t => {
        t.captureSources = [...new Set([...exactEntriesOf(t), ...entries])].join('\n');
        if (!sameRef && !t.mergedGuess) t.mergedGuess = JSON.stringify(guess);
        if (t.secondaryCaptureText == null) { t.secondaryCaptureText = sms.rawCaptureText; t.secondaryCaptureChannel = 'sms'; }
        if (took.ref) t.upiRefNo = sms.upiRefNo;
        if (took.name) t.merchantRaw = sms.merchantRaw;
        if (took.account) { t.accountRef = sms.accountRef; t.accountRefType = 'own_account'; }
        t.note = t.note ?? sms.note;
      });
      const free = !old.linkedTransactionId && !old.billSplitId && !old.repayment;
      const partner = sms.linkedTransactionId ? byId.get(sms.linkedTransactionId) : undefined;
      const other = partner && (copies.get(partner) ?? partner);
      if (free && other && !other.billSplitId && !other.repayment && (other === partner || !other.linkedTransactionId)) { // the SMS was one side of a transfer: the kept entry takes its place
        change(old, t => { t.linkedTransactionId = other.id; t.categoryId = system.internal_transfer; t.status = 'categorized'; });
        if (other === partner) change(other, t => { t.linkedTransactionId = old.id; });
      } else {
        if (partner && other === partner) change(partner, t => {
          const credit = t.direction === 'credit';
          t.linkedTransactionId = null; t.confidence = null; t.categoryId = credit ? system.money_received : system.uncategorized; t.status = credit ? 'categorized' : 'needs_review';
        });
        if (free && old.status === 'needs_review' && sms.status === 'categorized' && !partner) change(old, t => {
          t.categoryId = sms.categoryId; t.status = 'categorized'; t.confidence = sms.confidence; t.isRefund = sms.isRefund; t.refundFor = sms.refundFor; t.counterpartyContactId = sms.counterpartyContactId;
        });
      }
      closed.push(sms.id);
    }

    const importTimes = rows.filter(t => isImported(t) && t.createdAt.getTime() >= FIRST_IMPORTS).map(t => t.createdAt.getTime());
    /** 1.2.0 gave a notification's row its account after the user had stated the balance, and kept no list of those rows. */
    const gainedIn120 = (t: Transaction, adj: Transaction) => {
      if (t.captureChannel !== 'notification' || !t.accountRef || !hasSms(t) || t.createdAt > adj.createdAt || adj.createdAt.getTime() >= FIRST_IMPORTS) return false;
      if (t.mergedGuess) return (JSON.parse(t.mergedGuess) as MergedGuess).took.account;
      const at = t.updatedAt.getTime();
      return !t.linkedTransactionId && at >= FIRST_IMPORTS && importTimes.some(x => Math.abs(x - at) <= 2 * MIN_MS);
    };
    for (const acc of accounts) {
      const from = acc.openingAt?.getTime() ?? -Infinity; // older rows are inside the opening balance
      const accountOf = (t: Transaction) => t.accountRef ?? (newlyCounted.has(t.id) ? [...copies].find(([, old]) => old === t)?.[0].accountRef : null);
      const mine = rows.filter(t => t.amount > 0 && time(t) >= from && accountOf(t) === acc.id);
      const isAdjustment = (t: Transaction) => t.captureChannel === 'manual_entry' && t.rawCaptureText === BALANCE_ADJUSTMENT;
      const counted = new Set<Transaction>();
      let before = 0; // what the earlier adjustments already changed
      for (const adj of mine.filter(isAdjustment)) {
        let off = 0;
        for (const t of mine) {
          if (time(t) >= time(adj) || isAdjustment(t)) continue;
          const done = entriesOf(t).includes(COUNTED);
          const unknown = !done && ((isImported(t) && t.createdAt > adj.createdAt) || newlyCounted.has(t.id) || gainedIn120(t, adj));
          if (copies.has(t)) { if (!unknown) off += signed(t); } // merged away, but part of the balance when it was stated
          else if (unknown) { off -= signed(t); counted.add(t); }
        }
        const by = off - before;
        before = off;
        if (!by) continue;
        const now = signed(adj) + by;
        change(adj, t => { t.amount = Math.abs(now); t.direction = now < 0 ? 'debit' : 'credit'; });
        if (now === 0) closed.push(adj.id); // every payment it stood for is here
      }
      for (const t of counted) change(t, x => { x.captureSources = [...exactEntriesOf(x), COUNTED].join('\n'); });
    }

    const gone = new Set(closed);
    const batch: Model[] = [...changes].filter(([t]) => !gone.has(t.id)).map(([t, fns]) => t.prepareUpdate(x => fns.forEach(fn => fn(x))));
    for (const id of gone) batch.push(byId.get(id)!.prepareDestroyPermanently());
    if (batch.length) await db.batch(...batch);
    return copies.size;
  });
  for (const id of closed) cancelFallback(id).catch(e => console.error('fallback cancel failed', e));
  return merged;
}
