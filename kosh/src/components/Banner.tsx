import type React from 'react';
import { Pressable, Text, View } from 'react-native';
import { MaterialIcons } from '@expo/vector-icons';
import { useKoshTheme } from '@/theme/theme';
import { radius, spacing, typography } from '@/theme/tokens';

/** Home card with a tap action and, optionally, a dismiss button. `alert` uses the error colours. */
export function Banner({ icon, title, body, onPress, onDismiss, pressLabel, dismissLabel = 'Dismiss', alert }: {
  icon: React.ComponentProps<typeof MaterialIcons>['name']; title: string; body: string; onPress: () => void;
  onDismiss?: () => void; pressLabel?: string; dismissLabel?: string; alert?: boolean;
}) {
  const c = useKoshTheme();
  const fg = alert ? c.onErrorContainer : c.onSecondaryContainer;
  return (
    // Sibling buttons, not nested: TalkBack merges a pressable parent's children and Dismiss would be unreachable.
    <View style={{ flexDirection: 'row', alignItems: 'center', paddingRight: onDismiss ? spacing.stackGapMd : 0, borderRadius: radius.control, backgroundColor: alert ? c.errorContainer : c.secondaryContainer }}>
      <Pressable accessibilityRole="button" accessibilityLabel={pressLabel} onPress={onPress}
        style={{ flex: 1, flexDirection: 'row', alignItems: 'center', gap: spacing.stackGapMd, padding: spacing.stackGapMd }}>
        <MaterialIcons name={icon} size={24} color={fg} />
        <View style={{ flex: 1 }}>
          <Text style={[typography.bodyLgSemibold, { color: fg }]}>{title}</Text>
          <Text style={[typography.labelCaps, { color: fg }]}>{body}</Text>
        </View>
      </Pressable>
      {onDismiss && (
        <Pressable accessibilityRole="button" accessibilityLabel={dismissLabel} onPress={onDismiss} hitSlop={12}>
          <MaterialIcons name="close" size={24} color={fg} />
        </Pressable>
      )}
    </View>
  );
}
