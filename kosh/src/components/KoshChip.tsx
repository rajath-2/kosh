import { useEffect } from 'react';
import { Pressable, Text } from 'react-native';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import Animated, { interpolateColor, useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';
import { useKoshTheme } from '@/theme/theme';
import { motion, radius, spacing, typography } from '@/theme/tokens';

const APressable = Animated.createAnimatedComponent(Pressable);

/** Soft pill. Selection fades in with a check; press scales slightly. `color` = optional category dot. */
export function KoshChip({ label, selected, color, onPress, accessibilityRole = 'button' }: {
  label: string; selected?: boolean; color?: string; onPress?: () => void; accessibilityRole?: 'button' | 'radio';
}) {
  const c = useKoshTheme();
  const on = useSharedValue(selected ? 1 : 0);
  const pressed = useSharedValue(0);
  useEffect(() => { on.value = withTiming(selected ? 1 : 0, { duration: motion.selectMs }); }, [selected, on]);
  const style = useAnimatedStyle(() => ({
    backgroundColor: interpolateColor(on.value, [0, 1], [c.surfaceContainerLow, c.secondaryContainer]),
    transform: [{ scale: 1 - pressed.value * (1 - motion.pressScale) }],
  }));
  return (
    <APressable accessibilityRole={accessibilityRole}
      accessibilityState={accessibilityRole === 'radio' ? { checked: !!selected } : { selected: !!selected }}
      onPress={onPress} hitSlop={4}
      onPressIn={() => { pressed.value = withTiming(1, { duration: 90 }); }}
      onPressOut={() => { pressed.value = withTiming(0, { duration: motion.selectMs }); }}
      style={[{ flexDirection: 'row', alignItems: 'center', gap: 6, minHeight: 40, paddingHorizontal: spacing.stackGapMd, borderRadius: radius.chip, borderWidth: 1, borderColor: selected ? 'transparent' : `${c.outlineVariant}80` }, style]}>
      {selected && <MaterialCommunityIcons name="check" size={16} color={c.onSecondaryContainer} />}
      {color && !selected && <Text style={{ color }}>●</Text>}
      <Text style={[typography.labelCaps, { color: selected ? c.onSecondaryContainer : c.onSurfaceVariant }]}>{label.toUpperCase()}</Text>
    </APressable>
  );
}
