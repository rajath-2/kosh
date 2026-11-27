import { Pressable, Text, type StyleProp, type ViewStyle } from 'react-native';
import Animated, { useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';
import { useKoshTheme } from '@/theme/theme';
import { motion, radius, spacing, typography } from '@/theme/tokens';

type Props = { label: string; onPress: () => void; tonal?: boolean; disabled?: boolean; compact?: boolean; style?: StyleProp<ViewStyle> };
const APressable = Animated.createAnimatedComponent(Pressable);

/** Pill button. Filled (primaryContainer) by default; `tonal` = secondaryContainer. Press: slight scale + dim. */
export function KoshButton({ label, onPress, tonal, disabled, compact, style }: Props) {
  const c = useKoshTheme();
  const bg = disabled ? c.surfaceContainerHighest : tonal ? c.secondaryContainer : c.primaryContainer;
  const fg = disabled ? c.onSurfaceVariant : tonal ? c.onSecondaryContainer : c.onPrimaryContainer;
  const pressed = useSharedValue(0);
  const anim = useAnimatedStyle(() => ({
    opacity: 1 - pressed.value * 0.08,
    transform: [{ scale: 1 - pressed.value * (1 - motion.pressScale) }],
  }));
  return (
    <APressable accessibilityRole="button" accessibilityState={{ disabled: !!disabled }} disabled={disabled} onPress={onPress}
      onPressIn={() => { pressed.value = withTiming(1, { duration: 90 }); }}
      onPressOut={() => { pressed.value = withTiming(0, { duration: motion.selectMs }); }}
      hitSlop={compact ? 4 : 0}
      style={[{ minHeight: compact ? 40 : 52, alignItems: 'center', justifyContent: 'center', paddingHorizontal: compact ? spacing.stackGapMd : spacing.containerPadding, borderRadius: radius.chip, backgroundColor: bg }, anim, style]}>
      <Text style={[typography.bodyLgSemibold, { color: fg }]}>{label}</Text>
    </APressable>
  );
}
