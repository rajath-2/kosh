import { useCallback, useState } from 'react';
import { refreshAll } from '@/sync/refresh';

/** Spinner state + handler for a RefreshControl that re-derives balances, transfers and categories. */
export function usePullToRefresh() {
  const [refreshing, setRefreshing] = useState(false);
  const onRefresh = useCallback(() => {
    setRefreshing(true);
    refreshAll().finally(() => setRefreshing(false));
  }, []);
  return { refreshing, onRefresh };
}
