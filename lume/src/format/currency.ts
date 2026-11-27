// Indian digit grouping: 1,23,456.78. Input is paise (integer).
export function formatINR(paise: number): string {
  const sign = paise < 0 ? '-' : '';
  const abs = Math.abs(paise);
  const rupees = Math.floor(abs / 100);
  const p = abs % 100;
  return `${sign}₹${rupees.toLocaleString('en-IN')}.${String(p).padStart(2, '0')}`;
}

export function formatINRCompact(paise: number): string {
  const r = Math.round(paise / 100);
  if (r >= 100000) return `₹${(r / 100000).toFixed(1).replace(/\.0$/, '')}L`;
  if (r >= 1000) return `₹${(r / 1000).toFixed(1).replace(/\.0$/, '')}k`;
  return `₹${r}`;
}
