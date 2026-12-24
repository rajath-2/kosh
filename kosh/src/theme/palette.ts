// Matcha palette — Deep Plum #3D1219, Rice White #F7E9D7, Matcha Green #95CA41, plus bamboo/moss accents.
// Light: rice-white paper, plum ink. Dark: plum night, matcha highlights.
// Matcha #95CA41 is too light for text on rice white, so light mode uses it as a container/fill
// and a deep matcha (#3F6B1A) wherever green must carry text.
export const lightPalette = {
  primary: '#3d1219', onPrimary: '#f7e9d7', primaryContainer: '#ecd3d2', onPrimaryContainer: '#3d1219',
  secondary: '#3f6b1a', onSecondary: '#ffffff', secondaryContainer: '#95ca41', onSecondaryContainer: '#1e3008',
  tertiary: '#7a5a2c', onTertiary: '#ffffff', tertiaryContainer: '#ead7b5', onTertiaryContainer: '#3a2a10',
  error: '#b3261e', onError: '#ffffff', errorContainer: '#f9dedc', onErrorContainer: '#410e0b',
  background: '#f7e9d7', onBackground: '#2a1a1c',
  surface: '#f7e9d7', onSurface: '#2a1a1c', surfaceVariant: '#eadbc8', onSurfaceVariant: '#5a4a47',
  outline: '#85746f', outlineVariant: '#d6c6b4',
  surfaceContainerLowest: '#fff8ef', surfaceContainerLow: '#f3e4d0', surfaceContainer: '#eedfcb',
  surfaceContainerHigh: '#e8d8c3', surfaceContainerHighest: '#e2d2bc',
  inverseSurface: '#3d1219', inverseOnSurface: '#f7e9d7', inversePrimary: '#95ca41',
  credit: '#3f6b1a', warning: '#9a5b00',
  chart1: '#3d1219', chart2: '#6e9e2e', chart3: '#b07a3a', chart4: '#8c4a57', chart5: '#4f7f7a', chartOther: '#a89c90',
} as const;

export const darkPalette = {
  primary: '#95ca41', onPrimary: '#1e3008', primaryContainer: '#3e5a16', onPrimaryContainer: '#cdeb9a',
  secondary: '#e3b7bd', onSecondary: '#3d1219', secondaryContainer: '#5a2630', onSecondaryContainer: '#f7d9dd',
  tertiary: '#d9b67e', onTertiary: '#3a2a10', tertiaryContainer: '#5a4420', onTertiaryContainer: '#f3ddb5',
  error: '#f2b8b5', onError: '#601410', errorContainer: '#8c1d18', onErrorContainer: '#f9dedc',
  background: '#1f0a0e', onBackground: '#f7e9d7',
  surface: '#1f0a0e', onSurface: '#f7e9d7', surfaceVariant: '#4a2a2f', onSurfaceVariant: '#d9c4be',
  outline: '#a08a86', outlineVariant: '#4a2a2f',
  surfaceContainerLowest: '#18070a', surfaceContainerLow: '#2a1015', surfaceContainer: '#31151a',
  surfaceContainerHigh: '#3d1219', surfaceContainerHighest: '#4a1d25',
  inverseSurface: '#f7e9d7', inverseOnSurface: '#3d1219', inversePrimary: '#4e7a1c',
  credit: '#a9d86a', warning: '#f0b45c',
  chart1: '#95ca41', chart2: '#e3b7bd', chart3: '#d9b67e', chart4: '#6fb3a8', chart5: '#c88a5a', chartOther: '#8c7a78',
} as const;

// Coffee palette — espresso #591F0B / #2D0C05, latte #E8C5A5 / #DEAC76, caramel #D99937, mocha #724641.
// Fills are pastel (latte, caramel cream, mocha rose) like Ocean's; espresso carries the text.
const coffeeLight = {
  primary: '#591f0b', onPrimary: '#f6ead9', primaryContainer: '#ead6cf', onPrimaryContainer: '#2d0c05',
  secondary: '#794022', onSecondary: '#ffffff', secondaryContainer: '#efd2ae', onSecondaryContainer: '#2d0c05',
  tertiary: '#724641', onTertiary: '#ffffff', tertiaryContainer: '#dccfc2', onTertiaryContainer: '#2c2221',
  error: '#b3261e', onError: '#ffffff', errorContainer: '#f9dedc', onErrorContainer: '#410e0b',
  background: '#f4e9dd', onBackground: '#2d0c05',
  surface: '#f4e9dd', onSurface: '#2d0c05', surfaceVariant: '#e8d5c2', onSurfaceVariant: '#5c3a2c',
  outline: '#9e7148', outlineVariant: '#d6c0aa',
  surfaceContainerLowest: '#fbf5ee', surfaceContainerLow: '#f0e3d4', surfaceContainer: '#ebdccb',
  surfaceContainerHigh: '#e5d3c0', surfaceContainerHighest: '#dfc9b4',
  inverseSurface: '#2d0c05', inverseOnSurface: '#f4e9dd', inversePrimary: '#deac76',
  credit: '#3f6b1a', warning: '#9a5b00',
  chart1: '#591f0b', chart2: '#d99937', chart3: '#4f7a74', chart4: '#b5543a', chart5: '#9e7148', chartOther: '#c5b5a6',
} as const;

const coffeeDark = {
  primary: '#e3c4a2', onPrimary: '#2d0c05', primaryContainer: '#5a3a2c', onPrimaryContainer: '#f1dcc6',
  secondary: '#e6c08a', onSecondary: '#2d0c05', secondaryContainer: '#4a3226', onSecondaryContainer: '#ecd5bd',
  tertiary: '#c9b3a6', onTertiary: '#2c2221', tertiaryContainer: '#4d3a35', onTertiaryContainer: '#f1dcc6',
  error: '#f2b8b5', onError: '#601410', errorContainer: '#8c1d18', onErrorContainer: '#f9dedc',
  background: '#0a0503', onBackground: '#f1dcc6',
  surface: '#0a0503', onSurface: '#f1dcc6', surfaceVariant: '#3a1c0d', onSurfaceVariant: '#c6a988',
  outline: '#9e7148', outlineVariant: '#3a1c0d',
  surfaceContainerLowest: '#040202', surfaceContainerLow: '#120a07', surfaceContainer: '#1a0f0b',
  surfaceContainerHigh: '#22150f', surfaceContainerHighest: '#2b1b14',
  inverseSurface: '#e8c5a5', inverseOnSurface: '#2d0c05', inversePrimary: '#794022',
  credit: '#a9d86a', warning: '#e6c08a',
  chart1: '#f0d9b5', chart2: '#e0a04a', chart3: '#8fb3ab', chart4: '#d0735a', chart5: '#a5825f', chartOther: '#6b5a52',
} as const;

// Ocean palette — a beach from above. Light: dry sand paper, deep-sea ink, shallow aqua and seafoam, wet-sand brown.
// Dark: deep sea at dusk, with sand as the main accent and seafoam beside it.
const oceanLight = {
  primary: '#11615f', onPrimary: '#ffffff', primaryContainer: '#bfe3dc', onPrimaryContainer: '#0d3b3a',
  secondary: '#3b7f7a', onSecondary: '#ffffff', secondaryContainer: '#9fd6cf', onSecondaryContainer: '#0d3b3a',
  tertiary: '#8a6a45', onTertiary: '#ffffff', tertiaryContainer: '#e3cfae', onTertiaryContainer: '#3d2c14',
  error: '#b3261e', onError: '#ffffff', errorContainer: '#f9dedc', onErrorContainer: '#410e0b',
  background: '#f5ead9', onBackground: '#1d3436',
  surface: '#f5ead9', onSurface: '#1d3436', surfaceVariant: '#e8d8c0', onSurfaceVariant: '#4f5f5c',
  outline: '#8a8578', outlineVariant: '#d8c7ad',
  surfaceContainerLowest: '#fbf5ec', surfaceContainerLow: '#f1e4d0', surfaceContainer: '#ecdcc5',
  surfaceContainerHigh: '#e6d3ba', surfaceContainerHighest: '#dfcaae',
  inverseSurface: '#1d3436', inverseOnSurface: '#f5ead9', inversePrimary: '#7fcfc4',
  credit: '#2f6b4f', warning: '#9a5b00',
  chart1: '#11615f', chart2: '#5fb8ad', chart3: '#c9a47a', chart4: '#2f8f9d', chart5: '#8a6a45', chartOther: '#c4b8a6',
} as const;
const oceanDark = {
  primary: '#e3cfae', onPrimary: '#2a2012', primaryContainer: '#5a4630', onPrimaryContainer: '#f5ead9',
  secondary: '#8ccbc6', onSecondary: '#0f2f33', secondaryContainer: '#1f4f4d', onSecondaryContainer: '#d6efeb',
  tertiary: '#c9a47a', onTertiary: '#2a1d0c', tertiaryContainer: '#4a3a26', onTertiaryContainer: '#f0e0c6',
  error: '#f2b8b5', onError: '#601410', errorContainer: '#8c1d18', onErrorContainer: '#f9dedc',
  background: '#0d1f24', onBackground: '#f2e8d8',
  surface: '#0d1f24', onSurface: '#f2e8d8', surfaceVariant: '#2a4448', onSurfaceVariant: '#c4b8a3',
  outline: '#8a9a96', outlineVariant: '#2a4448',
  surfaceContainerLowest: '#08161a', surfaceContainerLow: '#102429', surfaceContainer: '#142b30',
  surfaceContainerHigh: '#1a343a', surfaceContainerHighest: '#213e44',
  inverseSurface: '#f5ead9', inverseOnSurface: '#11615f', inversePrimary: '#8a6a45',
  credit: '#9fd8b8', warning: '#e8c088',
  chart1: '#e3cfae', chart2: '#8ccbc6', chart3: '#a8865c', chart4: '#e08f7a', chart5: '#7fa6d9', chartOther: '#5d6e70',
} as const;

export const themes = {
  matcha: { label: 'Matcha', light: lightPalette, dark: darkPalette },
  coffee: { label: 'Coffee', light: coffeeLight, dark: coffeeDark },
  ocean: { label: 'Ocean', light: oceanLight, dark: oceanDark },
} as const;
export type ThemeName = keyof typeof themes;

// Material You: the system's tonal palettes (see modules/dynamic-color) mapped onto our roles the way Material 3 does.
// Each list holds Android's system_<palette>_{0,10,50,100,…,900,1000}, i.e. M3 tones 100, 99, 95, 90, 80 … 10, 0.
export type Tones = Record<'accent1' | 'accent2' | 'accent3' | 'neutral1' | 'neutral2', string[]>;
const STEP = [0, 10, 50, 100, 200, 300, 400, 500, 600, 700, 800, 900, 1000];
const mix = (a: string, b: string, t: number) => '#' + [1, 3, 5].map(i => {
  const v = Math.round(parseInt(a.slice(i, i + 2), 16) * (1 - t) + parseInt(b.slice(i, i + 2), 16) * t);
  return v.toString(16).padStart(2, '0');
}).join('');

const materialCharts = {
  light: { chart1: '#257de0', chart2: '#f47230', chart3: '#00b894', chart4: '#f2a600', chart5: '#ee7fac' },
  dark: { chart1: '#338ced', chart2: '#e76624', chart3: '#00a888', chart4: '#d28e05', chart5: '#e24d8b' },
};

export function fromTones(tones: Tones): { light: Palette; dark: Palette } {
  const t = (p: keyof Tones, step: number) => tones[p][STEP.indexOf(step)];
  const roles = (p: keyof Tones, dark: boolean) => dark
    ? [t(p, 200), t(p, 800), t(p, 700), t(p, 100)]
    : [t(p, 600), t(p, 0), t(p, 100), t(p, 900)];
  const scheme = (dark: boolean): Palette => {
    const [primary, onPrimary, primaryContainer, onPrimaryContainer] = roles('accent1', dark);
    const [secondary, onSecondary, secondaryContainer, onSecondaryContainer] = roles('accent2', dark);
    const [tertiary, onTertiary, tertiaryContainer, onTertiaryContainer] = roles('accent3', dark);
    const n = (s: number) => t('neutral1', s), v = (s: number) => t('neutral2', s);
    const base = dark ? darkPalette : lightPalette; // error, credit and warning keep their fixed meanings
    // Surface tones between Android's published steps (M3 uses e.g. T6/T12/T17 in dark) are blended from neighbours.
    const surfaces = dark
      ? { surface: mix(n(900), n(1000), 0.4), lowest: mix(n(900), n(1000), 0.6), low: n(900), container: mix(n(900), n(800), 0.2), high: mix(n(900), n(800), 0.7), highest: n(800) }
      : { surface: n(10), lowest: n(0), low: n(50), container: mix(n(50), n(100), 0.4), high: mix(n(50), n(100), 0.7), highest: n(100) };
    return {
      primary, onPrimary, primaryContainer, onPrimaryContainer,
      secondary, onSecondary, secondaryContainer, onSecondaryContainer,
      tertiary, onTertiary, tertiaryContainer, onTertiaryContainer,
      error: base.error, onError: base.onError, errorContainer: base.errorContainer, onErrorContainer: base.onErrorContainer,
      background: surfaces.surface, onBackground: dark ? n(100) : n(900),
      surface: surfaces.surface, onSurface: dark ? n(100) : n(900),
      surfaceVariant: dark ? v(700) : v(100), onSurfaceVariant: dark ? v(200) : v(700),
      outline: dark ? v(400) : v(500), outlineVariant: dark ? v(700) : v(200),
      surfaceContainerLowest: surfaces.lowest, surfaceContainerLow: surfaces.low, surfaceContainer: surfaces.container,
      surfaceContainerHigh: surfaces.high, surfaceContainerHighest: surfaces.highest,
      inverseSurface: dark ? n(100) : n(800), inverseOnSurface: dark ? n(800) : n(50), inversePrimary: dark ? t('accent1', 600) : t('accent1', 200),
      credit: base.credit, warning: base.warning,
      // Fixed hues: a wallpaper's accents can all be one tint, which made Trends' lines and the donut impossible to tell apart.
      ...(dark ? materialCharts.dark : materialCharts.light),
      chartOther: dark ? v(500) : v(300),
    };
  };
  return { light: scheme(false), dark: scheme(true) };
}
type Palette = Record<keyof typeof lightPalette, string>;
