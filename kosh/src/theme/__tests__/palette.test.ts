import { lightPalette, darkPalette, themes, fromTones } from '../palette';

// Material You check: a grey ramp at exactly Android's tones (M3 tone = CIE L*), so contrast depends only on the role mapping.
const toneHex = (tone: number) => {
  const y = tone > 8 ? ((tone + 16) / 116) ** 3 : tone / 903.3;
  const v = y <= 0.0031308 ? 12.92 * y : 1.055 * y ** (1 / 2.4) - 0.055;
  return '#' + Math.round(v * 255).toString(16).padStart(2, '0').repeat(3);
};
const ramp = [100, 99, 95, 90, 80, 70, 60, 50, 40, 30, 20, 10, 0].map(toneHex);
const material = fromTones({ accent1: ramp, accent2: ramp, accent3: ramp, neutral1: ramp, neutral2: ramp });
const all = [...Object.values(themes).flatMap(t => [t.light, t.dark]), material.light, material.dark];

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
  for (const p of all) for (const k of Object.keys(lightPalette)) expect(p).toHaveProperty(k);
  for (const k of keys) expect(lightPalette).toHaveProperty(k);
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

test.each(all)('text pairs meet WCAG AA', (p) => {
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
