import { MaterialCommunityIcons } from '@expo/vector-icons';
import type { BottomTabBarProps } from 'expo-router/js-tabs';
import { useEffect, useRef, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import Animated, { Easing, useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';
import { useKoshTheme } from '@/theme/theme';
import { motion, radius, typography } from '@/theme/tokens';

const PILL_W = 64;

type Icon = keyof typeof MaterialCommunityIcons.glyphMap;
// [filled (active), outlined (inactive)]
const ICONS: Record<string, [Icon, Icon]> = {
  index: ['home', 'home-outline'],
  history: ['receipt-text', 'receipt-text-outline'],
  transfers: ['swap-horizontal-bold', 'swap-horizontal'],
  trends: ['chart-box', 'chart-box-outline'],
  settings: ['cog', 'cog-outline'],
};

export function TabBar({ state, descriptors, navigation, insets }: BottomTabBarProps) {
  const colors = useKoshTheme();
  const [width, setWidth] = useState(0);
  const tabW = width / state.routes.length;
  const x = useSharedValue(0);
  const placed = useRef(false);
  useEffect(() => {
    if (!tabW) return;
    const to = state.index * tabW + (tabW - PILL_W) / 2;
    // First layout: put the pill in place; only later tab changes slide it.
    x.value = placed.current ? withTiming(to, { duration: 220, easing: Easing.out(Easing.cubic) }) : to; // quick glide; the sheet spring felt sluggish here
    placed.current = true;
  }, [state.index, tabW, x]);
  const pill = useAnimatedStyle(() => ({ transform: [{ translateX: x.value }] }));
  return (
    <View
      onLayout={e => setWidth(e.nativeEvent.layout.width)}
      style={[
        styles.container,
        { paddingBottom: 10 + insets.bottom },
      ]}
    >
      {/* Docked bar: solid tint. A BlurView here would sit inside its own blur target (render-node cycle), and
          nothing scrolls behind a docked bar anyway. */}
      <View style={[StyleSheet.absoluteFill, { backgroundColor: `${colors.surface}F0` }]} />
      {!!tabW && <Animated.View style={[styles.pill, { backgroundColor: colors.secondaryContainer }, pill]} />}
      {state.routes.map((route, index) => {
        const { options } = descriptors[route.key];
        const label = options.title ?? route.name;
        const isFocused = state.index === index;
        const color = isFocused ? colors.primary : colors.onSurfaceVariant;

        const onPress = () => {
          const event = navigation.emit({ type: 'tabPress', target: route.key, canPreventDefault: true });
          if (!isFocused && !event.defaultPrevented) {
            navigation.navigate(route.name, route.params);
          }
        };
        const onLongPress = () => navigation.emit({ type: 'tabLongPress', target: route.key });

        return (
          <Pressable
            key={route.key}
            accessibilityRole="tab"
            accessibilityState={isFocused ? { selected: true } : {}}
            accessibilityLabel={label}
            hitSlop={4}
            onPress={onPress}
            onLongPress={onLongPress}
            style={({ pressed }) => [styles.item, pressed && styles.itemPressed]}
          >
            <MaterialCommunityIcons name={(ICONS[route.name] ?? ['circle', 'circle-outline'])[isFocused ? 0 : 1]} size={24} color={color} />
            <Text style={[typography.labelCaps, styles.label, { color }]} numberOfLines={1}>
              {label}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  pill: { position: 'absolute', left: 0, top: 8, width: PILL_W, height: 32, borderRadius: radius.chip },
  container: {
    overflow: 'hidden',
    flexDirection: 'row',
    alignItems: 'center',
    paddingTop: 10,
  },
  item: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 2,
    paddingVertical: 2,
  },
  itemPressed: {
    transform: [{ scale: motion.pressScale }],
    opacity: 0.85,
  },
  label: {
    fontSize: 11,
  },
});
