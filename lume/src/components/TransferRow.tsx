import { StyleSheet, Text, View } from 'react-native';
import { MaterialIcons } from '@expo/vector-icons';
import { useLumeTheme } from '@/theme/theme';
import { radius, spacing, typography } from '@/theme/tokens';
import { formatINR } from '@/format/currency';
import type { TransferItem } from '@/format/transferItems';

type Props = { item: TransferItem; accountLabels: Record<string, string>; contactLabels: Record<string, string> };

const time = (d: Date) => d.toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit' });

export function TransferRow({ item, accountLabels, contactLabels }: Props) {
  const c = useLumeTheme();
  const sent = item.kind === 'sent';
  const acct = (ref: string | null) => (ref && accountLabels[ref]) || '?';
  const title = sent ? (item.contactId && contactLabels[item.contactId]) || item.merchantRaw : `${acct(item.fromRef)} → ${acct(item.toRef)}`;
  const amount = formatINR(item.amount).replace(/\.00$/, '');
  // Internal: green when the destination is known (credit leg exists), grey otherwise; sent: red.
  const color = sent ? c.error : item.toRef ? c.credit : c.outline;

  return (
    <View
      accessible
      accessibilityLabel={`${title}, ${sent ? 'money sent' : 'transfer'} ${amount}`}
      style={[
        styles.row,
        { backgroundColor: c.surfaceContainerLow },
        !sent && { borderStyle: 'dashed', borderColor: c.outline },
      ]}
    >
      {sent && <View style={[styles.bar, { backgroundColor: c.chart4 }]} />}
      <View style={[styles.icon, { backgroundColor: c.secondaryContainer }]}>
        <MaterialIcons name={sent ? 'send' : 'swap-horiz'} size={24} color={c.onSecondaryContainer} />
      </View>
      <View style={styles.mid}>
        <Text numberOfLines={1} style={[typography.bodyLgSemibold, { color: c.onSurface }]}>{title}</Text>
        <Text style={[typography.labelCaps, { color: c.onSurfaceVariant }]}>
          {sent ? '' : 'INTERNAL · '}{time(item.occurredAt)}
        </Text>
        {sent && (
          <View style={[styles.badge, { backgroundColor: c.tertiaryContainer }]}>
            <Text style={[typography.labelCaps, { color: c.onTertiaryContainer }]}>MONEY SENT</Text>
          </View>
        )}
      </View>
      <Text style={[typography.labelMonetary, { color }]}>{sent ? '-' : ''}{amount}</Text>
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
