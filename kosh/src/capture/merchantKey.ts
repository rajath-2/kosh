export function normalizeMerchantKey(raw: string): string {
  return raw.toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')   // any separator run (space, /, -, @) → single '_'
    .replace(/^_|_$/g, '');
}
