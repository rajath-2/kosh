// unsafeResetDatabase kills live WatermelonDB subscriptions; bumping the epoch lets the root layout remount observer screens.
let epoch = 0;
const listeners = new Set<() => void>();
export const getDbEpoch = () => epoch;
export const subscribeDbEpoch = (l: () => void) => { listeners.add(l); return () => { listeners.delete(l); }; };
export const bumpDbEpoch = () => { epoch++; listeners.forEach(l => l()); };

// One-shot notice that survives the Stack remount an import triggers (the screen that started it is gone by then).
let notice: string | null = null;
const noticeListeners = new Set<() => void>();
export const getNotice = () => notice;
export const subscribeNotice = (l: () => void) => { noticeListeners.add(l); return () => { noticeListeners.delete(l); }; };
export const setNotice = (n: string | null) => { notice = n; noticeListeners.forEach(l => l()); };
