import type { Database } from '@nozbe/watermelondb';
import { database } from './index';
import Category from './models/Category';

export const SYSTEM_KEYS = ['internal_transfer', 'money_sent', 'settlement', 'uncategorized'] as const;
export const DEFAULT_USER_CATEGORIES = ['Food', 'Transport', 'Shopping', 'Bills', 'Other'];

export async function seedIfNeeded(db: Database = database): Promise<void> {
  const categories = db.collections.get<Category>('categories');
  const count = await categories.query().fetchCount();
  if (count > 0) return;

  await db.write(async () => {
    for (const name of DEFAULT_USER_CATEGORIES) {
      await categories.create(c => { c.name = name; });
    }
    for (const key of SYSTEM_KEYS) {
      await categories.create(c => { c.name = humanize(key); c.systemKey = key; });
    }
  });
}

// One shared seeding run for the app DB: the provider and startup jobs both wait on it (and never seed twice).
let seeded: Promise<void> | null = null;
export const ensureSeeded = (): Promise<void> => (seeded ??= seedIfNeeded());

function humanize(key: string): string {
  return key.split('_').map(w => w[0].toUpperCase() + w.slice(1)).join(' ');
}
