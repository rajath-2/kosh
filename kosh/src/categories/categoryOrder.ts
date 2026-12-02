import AsyncStorage from '@react-native-async-storage/async-storage';

// shortcut: order lives on-device in AsyncStorage, not the DB, so it isn't in backups; move to a categories column if that matters.
const KEY = 'categoryOrder';
const listeners = new Set<(ids: string[]) => void>();

export async function getCategoryOrder(): Promise<string[]> {
  try { return JSON.parse((await AsyncStorage.getItem(KEY)) ?? '[]'); } catch { return []; }
}

export async function setCategoryOrder(ids: string[]): Promise<void> {
  await AsyncStorage.setItem(KEY, JSON.stringify(ids));
  listeners.forEach(l => l(ids));
}

export function subscribeCategoryOrder(l: (ids: string[]) => void): () => void {
  listeners.add(l);
  return () => listeners.delete(l);
}

/** Ordered ids first (in their order); ones never ordered keep their original order after them. */
export function sortByOrder<T extends { id: string }>(items: T[], order: string[]): T[] {
  const rank = new Map(order.map((id, i) => [id, i]));
  return items.map((x, i) => ({ x, r: rank.get(x.id) ?? order.length + i })).sort((a, b) => a.r - b.r).map(e => e.x);
}

/** `ids` with the one at `index` swapped one step up (-1) or down (+1); unchanged at the ends. */
export function moveId(ids: string[], index: number, delta: -1 | 1): string[] {
  const j = index + delta;
  if (j < 0 || j >= ids.length) return ids;
  const out = [...ids];
  [out[index], out[j]] = [out[j], out[index]];
  return out;
}
