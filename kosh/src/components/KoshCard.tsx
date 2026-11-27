import type { ReactNode } from 'react';
import { View, type StyleProp, type ViewStyle } from 'react-native';
import { useKoshTheme } from '@/theme/theme';
import { radius } from '@/theme/tokens';

export function KoshCard({ children, style }: { children: ReactNode; style?: StyleProp<ViewStyle> }) {
  const c = useKoshTheme();
  return <View style={[{ backgroundColor: c.surfaceContainer, borderRadius: radius.card, borderWidth: 1, borderColor: `${c.outlineVariant}80`, // glass edge, not a hard outline
 padding: 20 }, style]}>{children}</View>;
}
