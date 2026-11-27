import { Database } from '@nozbe/watermelondb';
import Category from '@/db/models/Category';
import Transaction from '@/db/models/Transaction';
import { CaptureService } from '@/capture/CaptureService';
import { parseActionId } from './fallbackLogic';

/** applied/stale: caller dismisses the notification; invalid: leave it so the user can retry. */
export type ActionResult = 'applied' | 'stale' | 'invalid';

export async function onActionPress(db: Database, transactionId: string, actionId: string, input?: string): Promise<ActionResult> {
  const action = parseActionId(actionId);
  if (!action) return 'invalid';
  const txn = await db.collections.get<Transaction>('transactions').find(transactionId).catch(() => null);
  // Old buttons must never overwrite a row handled elsewhere (and must not retrain the merchant map).
  if (!txn || txn.status !== 'needs_review') return 'stale';
  const cats = db.collections.get<Category>('categories');
  let categoryId: string;
  if (action.kind === 'category') {
    if (!(await cats.find(action.categoryId).catch(() => null))) return 'stale';
    categoryId = action.categoryId;
  } else {
    const name = (input ?? '').trim();
    if (!name) return 'invalid';
    const all = await cats.query().fetch();
    const hit = all.find(c => c.systemKey === null && c.name.toLowerCase() === name.toLowerCase());
    categoryId = hit ? hit.id : (await db.write(() => cats.create(c => { c.name = name; }))).id;
  }
  return (await new CaptureService(db).applyCategory(transactionId, categoryId, 'notification')) ? 'applied' : 'stale';
}
