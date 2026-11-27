import { useState } from 'react';
import { Text, TextInput, View, type TextInputProps } from 'react-native';
import { useKoshTheme } from '@/theme/theme';
import { fonts, radius, spacing, typography } from '@/theme/tokens';

type Props = Omit<TextInputProps, 'placeholder' | 'style'> & { label: string; mono?: boolean };

/** Internal label that shrinks to the top on focus or when filled; focus ring in `primary`. */
export function KoshInput({ label, mono, value, onFocus, onBlur, ...rest }: Props) {
  const c = useKoshTheme();
  const [focused, setFocused] = useState(false);
  const raised = focused || !!value;
  return (
    <View style={{ minHeight: 56, borderRadius: radius.control, backgroundColor: c.surfaceContainerHigh, borderWidth: focused ? 2 : 1, borderColor: focused ? c.primary : c.outline, paddingHorizontal: spacing.stackGapMd, justifyContent: 'center' }}>
      <Text pointerEvents="none" style={[raised ? typography.labelCaps : typography.bodyLg, { color: focused ? c.primary : c.onSurfaceVariant, position: 'absolute', left: spacing.stackGapMd, top: raised ? 6 : 16 }]}>{label}</Text>
      <TextInput
        accessibilityLabel={label} value={value} placeholderTextColor={c.onSurfaceVariant}
        onFocus={e => { setFocused(true); onFocus?.(e); }} onBlur={e => { setFocused(false); onBlur?.(e); }}
        style={[typography.bodyLg, { color: c.onSurface, paddingTop: raised ? 18 : 0, paddingBottom: 0, minHeight: 40 }, mono && { fontFamily: fonts.monetary }]}
        {...rest}
      />
    </View>
  );
}
