import { Pressable, Text, View } from 'react-native';
import { MaterialIcons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import { useKoshTheme } from '@/theme/theme';
import { radius, spacing, typography } from '@/theme/tokens';

export function NeedsReviewBanner({ count }: { count: number }) {
  const c = useKoshTheme();
  const router = useRouter();
  if (count <= 0) return null;
  return (
    <Pressable accessibilityRole="button" onPress={() => router.navigate('/history')}
      style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.stackGapMd, padding: spacing.stackGapMd, borderRadius: radius.control, backgroundColor: c.errorContainer }}>
      <MaterialIcons name="warning" size={24} color={c.onErrorContainer} />
      <View style={{ flex: 1 }}>
        <Text style={[typography.bodyLgSemibold, { color: c.onErrorContainer }]}>
          {count} transaction{count === 1 ? '' : 's'} need review
        </Text>
        <Text style={[typography.labelCaps, { color: c.onErrorContainer }]}>Categorize to keep budgets accurate</Text>
      </View>
      <MaterialIcons name="chevron-right" size={24} color={c.onErrorContainer} />
    </Pressable>
  );
}
