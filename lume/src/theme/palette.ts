// Nature palette — Deep Plum #3D1219, Rice White #F7E9D7, Matcha Green #95CA41, plus bamboo/moss accents.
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
