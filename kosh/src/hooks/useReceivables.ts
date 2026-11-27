import { useEffect, useState } from 'react';
import { useDatabase } from '@/db/provider';
import { observeReceivables } from '@/receivables/ReceivableService';
import type Receivable from '@/db/models/Receivable';

/** null while the first emission is pending. */
export function useReceivables(): Receivable[] | null {
  const db = useDatabase();
  const [rows, setRows] = useState<Receivable[] | null>(null);
  useEffect(() => {
    const sub = observeReceivables(db).subscribe(setRows);
    return () => sub.unsubscribe();
  }, [db]);
  return rows;
}
