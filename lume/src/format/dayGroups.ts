export type DaySection<T> = { title: string; data: T[] };

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const dayKey = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();

export function dayLabel(d: Date, now: Date = new Date()): string {
  const diff = Math.round((dayKey(now) - dayKey(d)) / 86400000);
  if (diff === 0) return 'Today';
  if (diff === 1) return 'Yesterday';
  const base = `${MONTHS[d.getMonth()]} ${d.getDate()}`;
  return d.getFullYear() === now.getFullYear() ? base : `${base}, ${d.getFullYear()}`;
}

/** Groups items (already sorted newest-first) into consecutive day sections. */
export function groupByDay<T>(items: T[], getDate: (t: T) => Date, now: Date = new Date()): DaySection<T>[] {
  const out: DaySection<T>[] = [];
  let lastKey = NaN;
  for (const it of items) {
    const d = getDate(it);
    const k = dayKey(d);
    if (k !== lastKey) { out.push({ title: dayLabel(d, now), data: [] }); lastKey = k; }
    out[out.length - 1].data.push(it);
  }
  return out;
}
