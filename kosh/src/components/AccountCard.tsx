import { useEffect, useRef, useState } from 'react';
import { Alert, Text, View } from 'react-native';
import { useDatabase } from '@/db/provider';
import type OwnAccount from '@/db/models/OwnAccount';
import type Transaction from '@/db/models/Transaction';
import { assignAccount, isOverdue, withoutAccount } from '@/capture/assignAccount';
import { KoshButton } from '@/components/KoshButton';
import { formatINR } from '@/format/currency';
import { merchantName } from '@/format/merchantName';
import { hapticSuccess } from '@/lib/haptics';
import { useKoshTheme } from '@/theme/theme';
import { radius, spacing, typography } from '@/theme/tokens';

/** Home prompt for a payment only a UPI app reported: which account was it? Until answered no balance counts it. One at a time. */
export function AccountCard({ accounts }: { accounts: OwnAccount[] }) {
  const c = useKoshTheme();
  const db = useDatabase();
  const [rows, setRows] = useState<Transaction[]>([]);
  const busy = useRef(false); // guards double-tap: the next payment takes this one's place
  useEffect(() => {
    const sub = withoutAccount(db).observeWithColumns(['amount', 'merchant_raw', 'direction']).subscribe(setRows);
    return () => sub.unsubscribe();
  }, [db]);
  const waiting = rows.filter(isOverdue), txn = waiting[0];
  if (!txn || !accounts.length) return null;
  const credit = txn.direction === 'credit';
  const name = merchantName(txn.merchantRaw, txn.direction), amount = formatINR(txn.amount).replace(/\.00$/, '');
  const pick = async (accountId: string | null) => {
    if (busy.current) return;
    busy.current = true;
    try { await assignAccount(txn.id, accountId, db); hapticSuccess(); }
    catch (e) { console.error('assign account failed', e); Alert.alert('Something went wrong', 'Please try again.'); }
    finally { busy.current = false; }
  };
  return (
    <View style={{ padding: spacing.stackGapMd, gap: spacing.stackGapSm, borderRadius: radius.control, backgroundColor: c.surfaceContainer }}>
      <Text style={[typography.bodyLgSemibold, { color: c.onSurface }]}>{credit ? `${amount} from ${name}` : `${amount} to ${name}`}</Text>
      <Text style={[typography.bodyLg, { color: c.onSurfaceVariant }]}>
        Not in your balance yet: no bank SMS came for it. Which account {credit ? 'did it go to' : 'did it come from'}?{waiting.length > 1 ? ` ${waiting.length - 1} more after this.` : ''}
      </Text>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: spacing.stackGapSm }}>
        {accounts.map(a => <KoshButton key={a.id} compact label={a.label} onPress={() => pick(a.id)} />)}
        <KoshButton compact tonal label="None of these" onPress={() => pick(null)} />
      </View>
    </View>
  );
}
