import { useEffect, useState } from 'react';
import type { Database } from '@nozbe/watermelondb';
import { observeCategories } from './transactionQueries';
import { useDatabase } from '@/db/provider';
import type Category from '@/db/models/Category';

const NOT_PICKABLE = ['internal_transfer', 'settlement', 'uncategorized']; // need structured flows

export function useCategories(db?: Database) {
  const ctxDb = useDatabase();
  const database = db ?? ctxDb;
  const [categories, setCategories] = useState<Category[]>([]);
  useEffect(() => {
    const sub = observeCategories(database).subscribe(setCategories);
    return () => sub.unsubscribe();
  }, [database]);
  const pickable = categories.filter(c => !c.systemKey || !NOT_PICKABLE.includes(c.systemKey));
  return { categories, pickable };
}
