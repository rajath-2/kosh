import { useEffect, useState } from 'react';
import type { Database } from '@nozbe/watermelondb';
import { observeCategories } from './transactionQueries';
import { useDatabase } from '@/db/provider';
import type Category from '@/db/models/Category';
import { getCategoryOrder, sortByOrder, subscribeCategoryOrder } from '@/categories/categoryOrder';

const NOT_PICKABLE = ['internal_transfer', 'settlement', 'uncategorized']; // need structured flows

/** Categories in the user's chosen order (Settings → Categories). */
export function useCategories(db?: Database) {
  const ctxDb = useDatabase();
  const database = db ?? ctxDb;
  const [raw, setRaw] = useState<Category[]>([]);
  const [order, setOrder] = useState<string[]>([]);
  useEffect(() => {
    const sub = observeCategories(database).subscribe(setRaw);
    return () => sub.unsubscribe();
  }, [database]);
  useEffect(() => {
    let live = true;
    getCategoryOrder().then(o => { if (live) setOrder(o); });
    const off = subscribeCategoryOrder(setOrder);
    return () => { live = false; off(); };
  }, []);
  const categories = sortByOrder(raw, order);
  const pickable = categories.filter(c => !c.systemKey || !NOT_PICKABLE.includes(c.systemKey));
  return { categories, pickable };
}
