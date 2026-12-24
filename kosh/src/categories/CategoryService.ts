import { Q, type Database } from '@nozbe/watermelondb';
import { database as defaultDatabase } from '@/db';
import type Category from '@/db/models/Category';
import type Transaction from '@/db/models/Transaction';
import type Budget from '@/db/models/Budget';
import type Contact from '@/db/models/Contact';
import { systemCategoryId } from '@/transfers/TransferService';

const norm = (s: string) => s.trim().toLowerCase();

async function assertNameFree(db: Database, name: string, exceptId?: string) {
  if (!name.trim()) throw new Error('Name is required');
  const all = await db.get<Category>('categories').query().fetch();
  if (all.some(c => c.id !== exceptId && norm(c.name) === norm(name))) throw new Error('A category with that name already exists');
}

export async function addCategory(name: string, db: Database = defaultDatabase): Promise<Category> {
  await assertNameFree(db, name);
  return db.write(() => db.get<Category>('categories').create(c => { c.name = name.trim(); c.systemKey = null; }));
}

export async function setCategoryIcon(id: string, icon: string, db: Database = defaultDatabase): Promise<void> {
  const cat = await db.get<Category>('categories').find(id);
  await db.write(() => cat.update(c => { c.icon = icon; }));
}

/** Name only; system_key untouched. System categories are protected. */
export async function renameCategory(id: string, name: string, db: Database = defaultDatabase): Promise<void> {
  const cat = await db.get<Category>('categories').find(id);
  if (cat.isSystem) throw new Error('System categories cannot be renamed');
  await assertNameFree(db, name, id);
  await db.write(async () => { await cat.update(c => { c.name = name.trim(); }); });
}

/** Its transactions go to needs_review under 'uncategorized'; budgets, merchant-map rows and contact defaults pointing at it are removed/cleared. */
export async function deleteCategory(id: string, db: Database = defaultDatabase): Promise<void> {
  const cat = await db.get<Category>('categories').find(id);
  if (cat.isSystem) throw new Error('System categories cannot be deleted');
  const uncategorizedId = await systemCategoryId('uncategorized', db);
  await db.write(async () => {
    // Reads inside the write so a capture landing in between is not missed.
    const [txns, budgets, maps, contacts] = await Promise.all([
      db.get<Transaction>('transactions').query(Q.where('category_id', id)).fetch(),
      db.get<Budget>('budgets').query(Q.where('category_id', id)).fetch(),
      db.get('category_merchant_map').query(Q.where('category_id', id)).fetch(),
      db.get<Contact>('contacts').query(Q.where('default_category_id', id)).fetch(), // would dangle otherwise (import validation rejects it)
    ]);
    await db.batch(
      ...txns.map(t => t.prepareUpdate(x => { x.categoryId = uncategorizedId; x.status = 'needs_review'; x.confidence = null; })),
      ...contacts.map(k => k.prepareUpdate(x => { x.defaultCategoryId = null; })),
      ...budgets.map(b => b.prepareDestroyPermanently()),
      ...maps.map(m => m.prepareDestroyPermanently()),
      cat.prepareDestroyPermanently(),
    );
  });
}
