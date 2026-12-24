import type React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { MaterialIcons } from '@expo/vector-icons';
import type Transaction from '@/db/models/Transaction';
import type Category from '@/db/models/Category';
import { useKoshTheme } from '@/theme/theme';
import { radius, spacing, typography } from '@/theme/tokens';
import { categoryIcon } from '@/format/categoryIcon';
import { merchantName } from '@/format/merchantName';
import { dayLabel } from '@/format/dayGroups';
import { formatINR } from '@/format/currency';

type Props = { txn: Transaction; category?: Category; highContrast?: boolean; /** For lists not grouped by day: older rows show the day instead of the time. */ dated?: boolean };

const time = (d: Date) => d.toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit' });

export function TransactionRow({ txn, category, highContrast, dated }: Props) {
  const c = useKoshTheme();
  const key = category?.systemKey;
  const isTransfer = key === 'internal_transfer';
  const isSent = key === 'money_sent';
  const isReceived = key === 'money_received';
  const review = txn.status === 'needs_review';
  const credit = txn.direction === 'credit';
  const label = review ? 'Uncategorized' : txn.repayment ? 'Repayment' : `${category?.name ?? 'Uncategorized'}${txn.isRefund ? ' refund' : ''}`;
  const icon: React.ComponentProps<typeof MaterialIcons>['name'] = isTransfer ? 'swap-horiz' : isSent ? 'send' : review ? 'help-outline' : categoryIcon(category?.name, key, category?.icon);
  const muted = isTransfer;
  const amountColor = muted ? c.outline : credit ? c.credit : c.error;
  const amount = txn.amount > 0 ? formatINR(txn.amount).replace(/\.00$/, '') : '—'; // unparsed rows have no amount yet

  return (
    <View
      accessible
      accessibilityLabel={`${merchantName(txn.merchantRaw, txn.direction)}${txn.note ? `, ${txn.note}` : ''}, ${label}, ${credit ? 'received' : 'spent'} ${amount}`}
      style={[
        styles.row,
        { backgroundColor: highContrast ? c.errorContainer : c.surfaceContainerLow },
        isTransfer && { borderStyle: 'dashed', borderColor: c.outline },
      ]}
    >
      {(isSent || isReceived) && <View style={[styles.bar, { backgroundColor: isSent ? c.secondary : c.credit }]} />}
      <View style={[styles.icon, { backgroundColor: c.secondaryContainer }]}>
        <MaterialIcons name={icon} size={24} color={c.onSecondaryContainer} />
      </View>
      <View style={styles.mid}>
        <Text numberOfLines={1} style={[typography.bodyLgSemibold, { color: muted ? c.outline : c.onSurface }]}>
          {merchantName(txn.merchantRaw, txn.direction)}
        </Text>
        {!!txn.note && <Text numberOfLines={1} style={[typography.bodyNote, { color: c.onSurfaceVariant }]}>{txn.note}</Text>}
        <Text style={[typography.labelCaps, { color: c.onSurfaceVariant }]}>
          {label.toUpperCase()} · {dated && dayLabel(txn.occurredAt) !== 'Today' ? dayLabel(txn.occurredAt).toUpperCase() : time(txn.occurredAt)}
        </Text>
      </View>
      <Text style={[typography.labelMonetary, { color: amountColor }]}>{txn.amount <= 0 ? '' : credit ? '+' : '-'}{amount}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.stackGapMd, padding: spacing.stackGapMd, borderRadius: radius.control, overflow: 'hidden', borderWidth: 1, borderColor: 'transparent' },
  bar: { position: 'absolute', left: 0, top: 0, bottom: 0, width: 4 },
  icon: { width: 48, height: 48, borderRadius: radius.avatar, alignItems: 'center', justifyContent: 'center' },
  mid: { flex: 1, gap: 2 },
});
