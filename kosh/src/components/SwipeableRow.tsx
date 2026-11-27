import { useRef, type ReactNode } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import ReanimatedSwipeable, { type SwipeableMethods } from 'react-native-gesture-handler/ReanimatedSwipeable';
import { hapticLight } from '@/lib/haptics';
import { useKoshTheme } from '@/theme/theme';
import { radius, typography } from '@/theme/tokens';

type Props = { children: ReactNode; onCategorize?: () => void; onMore?: () => void };

/** Swipe left to reveal Categorize / More. Actions close the row after firing. */
export function SwipeableRow({ children, onCategorize, onMore }: Props) {
  const c = useKoshTheme();
  const ref = useRef<SwipeableMethods>(null);
  const act = (fn: () => void) => () => { ref.current?.close(); fn(); };
  return (
    <ReanimatedSwipeable
      ref={ref} friction={2} rightThreshold={40} overshootRight={false}
      onSwipeableOpen={hapticLight}
      renderRightActions={() => (
        <View style={styles.actions}>
          {onCategorize && (
            <Pressable accessibilityRole="button" accessibilityLabel="Categorize" onPress={act(onCategorize)} style={[styles.action, { backgroundColor: c.primaryContainer }]}>
              <Text style={[typography.labelCaps, { color: c.onPrimaryContainer }]}>CATEGORIZE</Text>
            </Pressable>
          )}
          {onMore && (
            <Pressable accessibilityRole="button" accessibilityLabel="More" onPress={act(onMore)} style={[styles.action, { backgroundColor: c.secondaryContainer }]}>
              <Text style={[typography.labelCaps, { color: c.onSecondaryContainer }]}>MORE</Text>
            </Pressable>
          )}
        </View>
      )}
    >
      {children}
    </ReanimatedSwipeable>
  );
}

const styles = StyleSheet.create({
  actions: { flexDirection: 'row', gap: 8, paddingLeft: 8 },
  action: { width: 88, alignItems: 'center', justifyContent: 'center', borderRadius: radius.control },
});
