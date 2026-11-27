import { lightPalette, darkPalette } from '../palette';

test('light palette has all semantic tokens', () => {
  expect(lightPalette.primary).toBe('#3d1219');
  expect(lightPalette.surfaceContainer).toBe('#eedfcb');
  expect(lightPalette.onSurface).toBe('#2a1a1c');
});

test('dark palette flips surface/on-surface contrast', () => {
  expect(darkPalette.surface).toBe('#1f0a0e');
  expect(darkPalette.onSurface).toBe('#f7e9d7');
});

test('palettes contain required keys', () => {
  const keys = ['primary', 'onPrimary', 'primaryContainer', 'onPrimaryContainer',
    'secondary', 'secondaryContainer', 'surface', 'onSurface', 'surfaceVariant',
    'onSurfaceVariant', 'surfaceContainerLowest', 'surfaceContainerLow',
    'surfaceContainer', 'surfaceContainerHigh', 'surfaceContainerHighest',
    'outline', 'outlineVariant', 'error', 'errorContainer', 'onError',
    'onErrorContainer', 'inverseSurface', 'inverseOnSurface', 'inversePrimary'];
  for (const k of keys) {
    expect(lightPalette).toHaveProperty(k);
    expect(darkPalette).toHaveProperty(k);
  }
});

// WCAG contrast: text pairs must stay readable (≥4.5 body text, ≥3 large/UI).
const lum = (hex: string) => {
  const c = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255)
    .map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
  return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
};
const contrast = (a: string, b: string) => {
  const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p);
  return (x + 0.05) / (y + 0.05);
};

test.each([lightPalette, darkPalette])('text pairs meet WCAG AA', (p) => {
  const pairs: [string, string][] = [
    [p.onSurface, p.surface], [p.onSurfaceVariant, p.surface], [p.onPrimary, p.primary],
    [p.onPrimaryContainer, p.primaryContainer], [p.onSecondary, p.secondary],
    [p.onSecondaryContainer, p.secondaryContainer], [p.onTertiary, p.tertiary],
    [p.onError, p.error], [p.onErrorContainer, p.errorContainer],
    [p.inverseOnSurface, p.inverseSurface], [p.onSurface, p.surfaceContainerHighest],
    [p.credit, p.surface], [p.error, p.surface],
  ];
  for (const [fg, bg] of pairs) expect(contrast(fg, bg)).toBeGreaterThanOrEqual(4.5);
  expect(contrast(p.warning, p.surface)).toBeGreaterThanOrEqual(3);
});
