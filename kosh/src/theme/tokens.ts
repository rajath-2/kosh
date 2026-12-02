import type { TextStyle } from 'react-native';

export const spacing = { unit: 4, containerPadding: 20, stackGapSm: 8, stackGapMd: 16, sectionMargin: 32 };
export const radius = { card: 24, control: 16, chip: 9999, avatar: 9999 };
// One motion language: sheets spring, selection/fades are short timings, presses scale slightly.
export const motion = { sheetSpring: { damping: 22, stiffness: 220, mass: 0.9 }, fadeMs: 180, selectMs: 160, pressScale: 0.96 };

// Android needs one font family per weight. The .ttf files ship in android/app/src/main/assets/fonts, where React
// Native resolves a fontFamily by file name, so these apply from the first frame (no runtime loading to miss).
const FAMILY = { 400: 'Inter_400Regular', 600: 'Inter_600SemiBold', 700: 'Inter_700Bold', mono: 'JetBrainsMono_500Medium' } as const;

export const fonts = { ui: FAMILY[400], monetary: FAMILY.mono };

const font = (weight: 400 | 600 | 700 | 'mono', rest: TextStyle): TextStyle => ({ ...rest, fontFamily: FAMILY[weight] });

export const typography: Record<string, TextStyle> = {
  displayLg: font(700, { fontSize: 44, lineHeight: 52, letterSpacing: -0.02 * 44 }),
  headlineMdMobile: font(600, { fontSize: 24, lineHeight: 32 }),
  bodyLg: font(400, { fontSize: 16, lineHeight: 24 }),
  bodyLgSemibold: font(600, { fontSize: 16, lineHeight: 24 }),
  labelCaps: font(700, { fontSize: 12, lineHeight: 16, letterSpacing: 0.05 * 12 }),
  labelMonetary: font('mono', { fontSize: 18, lineHeight: 24 }),
  bodyNote: font('mono', { fontSize: 14, lineHeight: 20 }),
};
