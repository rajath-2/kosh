import { useEffect, useState } from 'react';
import type { Database } from '@nozbe/watermelondb';
import { observeCategories, observeTransactions } from './transactionQueries';
import { useDatabase } from '@/db/provider';
import type Transaction from '@/db/models/Transaction';
import type Category from '@/db/models/Category';

/** Observes transactions split by status plus a categoryId -> Category map (Relation is async, so we join here). */
export function useTransactions(db?: Database) {
  const ctxDb = useDatabase();
  const database = db ?? ctxDb;
  const [needsReview, setNeedsReview] = useState<Transaction[]>([]);
  const [categorized, setCategorized] = useState<Transaction[]>([]);
  const [categories, setCategories] = useState<Record<string, Category>>({});

  useEffect(() => {
    const subs = [
      observeTransactions(database, 'needs_review').subscribe(setNeedsReview),
      observeTransactions(database, 'categorized').subscribe(setCategorized),
      observeCategories(database).subscribe(cs => setCategories(Object.fromEntries(cs.map(c => [c.id, c])))),
    ];
    return () => subs.forEach(s => s.unsubscribe());
  }, [database]);

  return { needsReview, categorized, categories };
}
