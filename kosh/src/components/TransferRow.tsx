import { StyleSheet, Text, View } from 'react-native';
import { MaterialIcons } from '@expo/vector-icons';
import { useKoshTheme } from '@/theme/theme';
import { radius, spacing, typography } from '@/theme/tokens';
import { formatINR } from '@/format/currency';
import { merchantName } from '@/format/merchantName';
import type { TransferItem } from '@/format/transferItems';

type Props = { item: TransferItem; accountLabels: Record<string, string>; contactLabels: Record<string, string> };

const time = (d: Date) => d.toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit' });

export function TransferRow({ item, accountLabels, contactLabels }: Props) {
  const c = useKoshTheme();
  const sent = item.kind === 'sent', received = item.kind === 'received', person = sent || received;
  const acct = (ref: string | null) => (ref && accountLabels[ref]) || '?';
  const title = item.kind === 'internal' ? `${acct(item.fromRef)} → ${acct(item.toRef)}` : (item.contactId && contactLabels[item.contactId]) || merchantName(item.merchantRaw, item.kind === 'received' ? 'credit' : 'debit');
  const amount = formatINR(item.amount).replace(/\.00$/, '');
  // Internal: green when the destination is known (credit leg exists), grey otherwise; sent: red; received: green.
  const color = sent ? c.error : item.kind === 'internal' && !item.toRef ? c.outline : c.credit;

  return (
    <View
      accessible
      accessibilityLabel={`${title}, ${sent ? 'money sent' : received ? 'money received' : 'transfer'} ${amount}`}
      style={[
        styles.row,
        { backgroundColor: c.surfaceContainerLow },
        !person && { borderStyle: 'dashed', borderColor: c.outline },
      ]}
    >
      {person && <View style={[styles.bar, { backgroundColor: sent ? c.secondary : c.credit }]} />}
      <View style={[styles.icon, { backgroundColor: c.secondaryContainer }]}>
        <MaterialIcons name={sent ? 'send' : received ? 'call-received' : 'swap-horiz'} size={24} color={c.onSecondaryContainer} />
      </View>
      <View style={styles.mid}>
        <Text numberOfLines={1} style={[typography.bodyLgSemibold, { color: c.onSurface }]}>{title}</Text>
        <Text style={[typography.labelCaps, { color: c.onSurfaceVariant }]}>
          {person ? '' : 'INTERNAL · '}{time(item.occurredAt)}
        </Text>
        {person && (
          <View style={[styles.badge, { backgroundColor: c.tertiaryContainer }]}>
            <Text style={[typography.labelCaps, { color: c.onTertiaryContainer }]}>{sent ? 'MONEY SENT' : 'RECEIVED'}</Text>
          </View>
        )}
      </View>
      <Text style={[typography.labelMonetary, { color }]}>{sent ? '-' : received ? '+' : ''}{amount}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.stackGapMd, padding: spacing.stackGapMd, borderRadius: radius.control, overflow: 'hidden', borderWidth: 1, borderColor: 'transparent' },
  bar: { position: 'absolute', left: 0, top: 0, bottom: 0, width: 4 },
  icon: { width: 48, height: 48, borderRadius: radius.avatar, alignItems: 'center', justifyContent: 'center' },
  mid: { flex: 1, gap: 2 },
  badge: { alignSelf: 'flex-start', paddingHorizontal: spacing.stackGapSm, borderRadius: radius.chip },
});
