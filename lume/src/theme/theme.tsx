import React, { createContext, useContext, useMemo } from 'react';
import { useColorScheme } from 'react-native';
import { lightPalette, darkPalette } from './palette';

export const semanticTokens = {
  card: 'surfaceContainer', cardBorder: 'outlineVariant',
  buttonPrimary: 'primaryContainer', buttonPrimaryText: 'onPrimaryContainer',
  buttonSecondary: 'secondaryContainer', buttonSecondaryText: 'onSecondaryContainer',
  inputBg: 'surfaceContainerHigh', inputBorder: 'outline', inputFocusBorder: 'primary',
  modalOverlay: 'inverseSurface', chartFill: 'secondary', chartFillAlt: 'tertiary',
} satisfies Record<string, keyof LumeColors>;

export type LumeColors = Record<keyof typeof lightPalette, string>;
const ThemeContext = createContext<LumeColors>(lightPalette);

export function ThemeProvider({ children }: { children: React.ReactNode }) {
  const scheme = useColorScheme();
  const colors = useMemo(() => ({ ...(scheme === 'dark' ? darkPalette : lightPalette) }), [scheme]);
  return <ThemeContext.Provider value={colors}>{children}</ThemeContext.Provider>;
}

export function useLumeTheme() { return useContext(ThemeContext); }
