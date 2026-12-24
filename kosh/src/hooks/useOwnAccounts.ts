import { useEffect, useState } from 'react';
import type { Database } from '@nozbe/watermelondb';
import { useDatabase } from '@/db/provider';
import type OwnAccount from '@/db/models/OwnAccount';

export function useOwnAccounts(db?: Database): OwnAccount[] {
  const ctxDb = useDatabase();
  const database = db ?? ctxDb;
  const [accounts, setAccounts] = useState<OwnAccount[]>([]);
  useEffect(() => {
    const sub = database.get<OwnAccount>('own_accounts').query()
      .observeWithColumns(['label', 'account_tail', 'current_balance', 'opening_balance', 'opening_at', 'linked_source_sms_sender']).subscribe(setAccounts);
    return () => sub.unsubscribe();
  }, [database]);
  return accounts;
}
