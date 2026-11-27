import { fonts, typography } from '../tokens';
declare const __dirname: string; // jest runs under node

// Fonts ship inside the APK (android/app/src/main/assets/fonts), so the families apply from the first frame —
// no runtime loading that a render could miss.
test('per-weight Inter family and no synthetic fontWeight from the first render', () => {
  expect(typography.bodyLgSemibold).toMatchObject({ fontFamily: 'Inter_600SemiBold', fontSize: 16 });
  expect(typography.bodyLgSemibold.fontWeight).toBeUndefined();
  expect(typography.labelMonetary.fontFamily).toBe('JetBrainsMono_500Medium');
  expect(fonts.monetary).toBe('JetBrainsMono_500Medium');
});

test('every family typography uses is bundled as an Android font asset', () => {
  const { existsSync } = require('fs');
  const families = new Set(Object.values(typography).map(t => t.fontFamily));
  for (const f of families) expect(existsSync(`${__dirname}/../../../android/app/src/main/assets/fonts/${f}.ttf`)).toBe(true);
});
