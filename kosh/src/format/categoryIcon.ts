import type React from 'react';
import type { MaterialIcons } from '@expo/vector-icons';
import type { SystemKey } from '@/db/models/Category';

type IconName = React.ComponentProps<typeof MaterialIcons>['name'];

// shortcut: name-based map (no icon column on categories); add a column when users can create categories.
const BY_NAME: Record<string, IconName> = {
  food: 'restaurant', transport: 'directions-car', shopping: 'shopping-bag', bills: 'receipt-long', other: 'category',
};

export function categoryIcon(name: string | undefined, systemKey?: SystemKey): IconName {
  if (systemKey === 'settlement') return 'handshake';
  if (systemKey === 'money_received') return 'call-received';
  return BY_NAME[(name ?? '').toLowerCase()] ?? 'category';
}
