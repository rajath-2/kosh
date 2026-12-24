import { useEffect, useId, useState, type ReactNode } from 'react';
import { Keyboard, Platform, Pressable, ScrollView, StyleSheet, useWindowDimensions, View } from 'react-native';
import { BlurView } from 'expo-blur';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Animated, { runOnJS, useAnimatedKeyboard, useAnimatedStyle, useSharedValue, withSpring, withTiming } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useIsDark, useKoshTheme } from '@/theme/theme';
import { motion } from '@/theme/tokens';
import { useBlurTarget, useSheetRegistration } from './sheet/SheetHost';
import { shouldCloseOnRelease } from './sheet/sheetLogic';

/**
 * Frosted bottom sheet. Renders in SheetHost (same window as the app) so the BlurView can blur the live screen.
 * Same props as before; stays mounted through its exit animation.
 */
export function BlurSheet({ visible, onClose, children }: { visible: boolean; onClose: () => void; children: ReactNode }) {
  const id = useId();
  const [mounted, setMounted] = useState(visible);
  useEffect(() => { if (visible) setMounted(true); }, [visible]);
  useSheetRegistration(id, mounted ? {
    onClose,
    render: () => <Sheet visible={visible} onClose={onClose} onExited={() => setMounted(false)}>{children}</Sheet>,
  } : null);
  return null;
}

// Blur needs Android 12+ (API 31); below that the tint must hide what's behind on its own.
const TINT_ALPHA = Platform.OS === 'android' && (Platform.Version as number) < 31 ? 'F0' : 'B3';

function Sheet({ visible, onClose, onExited, children }: { visible: boolean; onClose: () => void; onExited: () => void; children: ReactNode }) {
  const c = useKoshTheme();
  const dark = useIsDark();
  const target = useBlurTarget();
  const insets = useSafeAreaInsets();
  const { height: winH } = useWindowDimensions();
  const keyboard = useAnimatedKeyboard();
  const height = useSharedValue(winH);
  const y = useSharedValue(winH);
  const drag = useSharedValue(0);
  const shown = useSharedValue(0);

  useEffect(() => {
    if (visible) {
      y.value = withSpring(0, motion.sheetSpring);
      shown.value = withTiming(1, { duration: motion.fadeMs });
    } else {
      Keyboard.dismiss(); // a focused field that unmounts hands focus to the screen behind, e.g. History's search box
      shown.value = withTiming(0, { duration: motion.fadeMs });
      y.value = withTiming(height.value, { duration: 220 }, done => { if (done) runOnJS(onExited)(); });
    }
  }, [visible]); // eslint-disable-line react-hooks/exhaustive-deps -- animate on visibility changes only

  const pan = Gesture.Pan()
    .activeOffsetY(8)
    .onUpdate(e => { drag.value = Math.max(0, e.translationY); })
    .onEnd(e => {
      if (shouldCloseOnRelease(drag.value, e.velocityY, height.value)) {
        y.value = drag.value; // exit animation continues from where the finger let go
        drag.value = 0;
        runOnJS(onClose)();
      } else {
        drag.value = withSpring(0, motion.sheetSpring);
      }
    });

  const scrim = useAnimatedStyle(() => ({ opacity: shown.value * 0.35 }));
  // Gesture-bar inset only when the keyboard is down; above the keyboard it would leave an empty band.
  const inset = useAnimatedStyle(() => ({ height: keyboard.height.value > 0 ? 0 : insets.bottom }));
  const sheet = useAnimatedStyle(() => ({
    bottom: keyboard.height.value,
    maxHeight: winH - insets.top - 24 - keyboard.height.value,
    transform: [{ translateY: y.value + drag.value }],
  }));

  return (
    <View style={StyleSheet.absoluteFill} pointerEvents={visible ? 'auto' : 'none'}>
      <Animated.View style={[StyleSheet.absoluteFill, { backgroundColor: c.inverseSurface }, scrim]}>
        <Pressable style={StyleSheet.absoluteFill} onPress={onClose} accessibilityLabel="Close" accessibilityRole="button" />
      </Animated.View>
      <Animated.View
        onLayout={e => { height.value = e.nativeEvent.layout.height; }}
        style={[styles.sheet, { borderColor: `${c.outlineVariant}99` }, sheet]}
        accessibilityViewIsModal
      >
        <BlurView blurTarget={target} blurMethod="dimezisBlurViewSdk31Plus" intensity={40} tint={dark ? 'dark' : 'light'} style={StyleSheet.absoluteFill} />
        <View style={[StyleSheet.absoluteFill, { backgroundColor: `${c.surface}${TINT_ALPHA}` }]} />
        <GestureDetector gesture={pan}>
          <Pressable style={styles.handleZone} onPress={onClose} accessibilityRole="button" accessibilityLabel="Close sheet"
            accessibilityHint="Drag down or tap to close">
            <View style={[styles.handle, { backgroundColor: `${c.onSurfaceVariant}66` }]} />
          </Pressable>
        </GestureDetector>
        <ScrollView keyboardShouldPersistTaps="handled" nestedScrollEnabled style={styles.body}
          contentContainerStyle={{ paddingBottom: 16 }}>
          {children}
        </ScrollView>
        <Animated.View testID="sheet-bottom-inset" style={inset} />
      </Animated.View>
    </View>
  );
}

const styles = StyleSheet.create({
  sheet: {
    position: 'absolute', left: 0, right: 0, overflow: 'hidden',
    borderTopLeftRadius: 28, borderTopRightRadius: 28, borderTopWidth: StyleSheet.hairlineWidth,
    borderLeftWidth: StyleSheet.hairlineWidth, borderRightWidth: StyleSheet.hairlineWidth,
  },
  handleZone: { height: 48, alignItems: 'center', justifyContent: 'center' },
  handle: { width: 36, height: 4, borderRadius: 2 },
  body: { flexGrow: 0, flexShrink: 1 }, // size to content (default flexGrow 1 collapses to 0 in an auto-height sheet), scroll past maxHeight
});
