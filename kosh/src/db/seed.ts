import { Q, type Database } from '@nozbe/watermelondb';
import { database } from './index';
import Category from './models/Category';
import type Transaction from './models/Transaction';

export const SYSTEM_KEYS = ['internal_transfer', 'money_sent', 'money_received', 'settlement', 'uncategorized'] as const;
export const DEFAULT_USER_CATEGORIES = ['Food', 'Transport', 'Shopping', 'Bills', 'Other'];

export async function seedIfNeeded(db: Database = database): Promise<void> {
  const categories = db.collections.get<Category>('categories');
  if ((await categories.query().fetchCount()) === 0) {
    await db.write(async () => {
      for (const name of DEFAULT_USER_CATEGORIES) await categories.create(c => { c.name = name; });
    });
  }
  await ensureSystemCategories(db);
}

/**
 * Adds any missing system category (first launch, an upgrade, or a restored older backup).
 * When Money Received is new, the DB predates it: received money filed under a user category or left for review
 * moves there once. Later choices are never overridden because this only runs when the category is created.
 */
export async function ensureSystemCategories(db: Database = database): Promise<void> {
  const categories = db.collections.get<Category>('categories');
  const all = await categories.query().fetch();
  const missing = SYSTEM_KEYS.filter(k => !all.some(c => c.systemKey === k));
  if (missing.length === 0) return;
  await db.write(async () => {
    const created: Partial<Record<(typeof SYSTEM_KEYS)[number], Category>> = {};
    for (const key of missing) created[key] = await categories.create(c => { c.name = humanize(key); c.systemKey = key; });
    const received = created.money_received;
    if (!received) return;
    const movable = new Set(all.filter(c => !c.systemKey || c.systemKey === 'uncategorized').map(c => c.id));
    const credits = await db.get<Transaction>('transactions').query(Q.where('direction', 'credit'), Q.where('bill_split_id', null)).fetch();
    await db.batch(...credits.filter(t => movable.has(t.categoryId) && t.amount > 0).map(t => t.prepareUpdate(x => {
      x.categoryId = received.id; x.status = 'categorized'; x.confidence = null;
    })));
  });
}

// One shared seeding run for the app DB: the provider and startup jobs both wait on it (and never seed twice).
let seeded: Promise<void> | null = null;
export const ensureSeeded = (): Promise<void> => (seeded ??= seedIfNeeded());

function humanize(key: string): string {
  return key.split('_').map(w => w[0].toUpperCase() + w.slice(1)).join(' ');
}
