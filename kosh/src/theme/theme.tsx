import React, { createContext, useContext, useMemo, useSyncExternalStore } from 'react';
import { AppState, useColorScheme } from 'react-native';
import { requireOptionalNativeModule } from 'expo';
import { StatusBar } from 'expo-status-bar';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { fromTones, lightPalette, themes, type ThemeName, type Tones } from './palette';

export const semanticTokens = {
  card: 'surfaceContainer', cardBorder: 'outlineVariant',
  buttonPrimary: 'primaryContainer', buttonPrimaryText: 'onPrimaryContainer',
  buttonSecondary: 'secondaryContainer', buttonSecondaryText: 'onSecondaryContainer',
  inputBg: 'surfaceContainerHigh', inputBorder: 'outline', inputFocusBorder: 'primary',
  modalOverlay: 'inverseSurface', chartFill: 'secondary', chartFillAlt: 'tertiary',
} satisfies Record<string, keyof KoshColors>;

export type KoshColors = Record<keyof typeof lightPalette, string>;
const ThemeContext = createContext<KoshColors>(lightPalette);

// shortcut: theme prefs live on-device in AsyncStorage (like category order), so they aren't in backups.
export const MODES = ['system', 'light', 'dark'] as const;
export type Mode = (typeof MODES)[number];
export type ThemeChoice = ThemeName | 'material';
export type ThemePrefs = { theme: ThemeChoice; mode: Mode };
const PREFS_KEY = 'themePrefs';
// Default is Material You; without wallpaper colours (below Android 12) it shows Matcha.
let prefs: ThemePrefs = { theme: 'material', mode: 'system' };
const listeners = new Set<() => void>();

/** Keeps only known values, so a corrupt or old stored blob falls back to defaults. */
export function parsePrefs(raw: string | null): ThemePrefs {
  let j: any = null;
  try { j = JSON.parse(raw ?? 'null'); } catch {}
  return { theme: j?.theme in themes || j?.theme === 'material' ? j.theme : 'material', mode: MODES.includes(j?.mode) ? j.mode : 'system' };
}
const loaded = AsyncStorage.getItem(PREFS_KEY).then(r => { prefs = parsePrefs(r); listeners.forEach(l => l()); }, () => {});

export async function setThemePrefs(patch: Partial<ThemePrefs>): Promise<void> {
  await loaded; // don't let a stored value arriving late overwrite this choice
  prefs = { ...prefs, ...patch };
  listeners.forEach(l => l()); // apply immediately; persisting is best-effort
  await AsyncStorage.setItem(PREFS_KEY, JSON.stringify(prefs));
}
const subscribe = (l: () => void) => { listeners.add(l); return () => { listeners.delete(l); }; };
export function useThemePrefs(): ThemePrefs { return useSyncExternalStore(subscribe, () => prefs); }

// Material You palettes from the wallpaper (Android 12+; null elsewhere and in tests). Re-read on resume: the wallpaper may change.
const DynamicColor = requireOptionalNativeModule<{ getTones(): Tones | null }>('DynamicColor');
const readDynamic = () => { try { const t = DynamicColor?.getTones(); return t ? fromTones(t) : null; } catch { return null; } };
let dynamic = readDynamic();
AppState.addEventListener('change', s => {
  if (s !== 'active') return;
  const next = readDynamic();
  if (JSON.stringify(next) !== JSON.stringify(dynamic)) { dynamic = next; listeners.forEach(l => l()); }
});
const useDynamic = () => useSyncExternalStore(subscribe, () => dynamic);

/** Themes to offer: the built-in ones, plus Material You when the device provides wallpaper colours. */
export function useThemeOptions() {
  const dyn = useDynamic();
  const opts: { key: ThemeChoice; label: string; dot: string }[] =
    (Object.keys(themes) as ThemeName[]).map(k => ({ key: k, label: themes[k].label, dot: themes[k].dark.primary }));
  if (dyn) opts.push({ key: 'material', label: 'Material You', dot: dyn.light.primary });
  return opts;
}

const DarkContext = createContext(false);

export function ThemeProvider({ children }: { children: React.ReactNode }) {
  const scheme = useColorScheme();
  const { theme, mode } = useThemePrefs();
  const dyn = useDynamic();
  const dark = mode === 'system' ? scheme === 'dark' : mode === 'dark';
  const source = theme === 'material' ? dyn ?? themes.matcha : themes[theme]; // Material You falls back if colours vanish
  const colors = useMemo(() => ({ ...source[dark ? 'dark' : 'light'] }), [source, dark]);
  return (
    <DarkContext.Provider value={dark}>
      <ThemeContext.Provider value={colors}>
        <StatusBar style={dark ? 'light' : 'dark'} />
        {children}
      </ThemeContext.Provider>
    </DarkContext.Provider>
  );
}

/** Whether the app is showing its dark palette (the app's own setting, or the system's when set to System). */
export function useIsDark() { return useContext(DarkContext); }
export function useKoshTheme() { return useContext(ThemeContext); }
