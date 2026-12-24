import type React from 'react';
import type { MaterialIcons } from '@expo/vector-icons';
import type { SystemKey } from '@/db/models/Category';

type IconName = React.ComponentProps<typeof MaterialIcons>['name'];

// Used until the user picks an icon for the category.
const BY_NAME: Record<string, IconName> = {
  food: 'restaurant', transport: 'directions-car', shopping: 'shopping-bag', bills: 'receipt-long', groceries: 'shopping-cart', entertainment: 'movie', other: 'category',
};

/** Offered in Settings → Categories. */
export const CATEGORY_ICONS: IconName[] = [
  'restaurant', 'local-cafe', 'shopping-cart', 'shopping-bag', 'directions-car', 'local-gas-station', 'directions-bus', 'flight',
  'home', 'receipt-long', 'bolt', 'wifi', 'phone-android', 'medical-services', 'fitness-center', 'school',
  'child-care', 'pets', 'movie', 'sports-esports', 'music-note', 'card-giftcard', 'volunteer-activism', 'content-cut',
  'checkroom', 'build', 'savings', 'trending-up', 'work', 'category',
];

export function categoryIcon(name: string | undefined, systemKey?: SystemKey, icon?: string | null): IconName {
  if (systemKey === 'settlement') return 'handshake';
  if (systemKey === 'money_received') return 'call-received';
  if (icon) return icon as IconName;
  return BY_NAME[(name ?? '').toLowerCase()] ?? 'category';
}
