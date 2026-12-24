import { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { MaterialIcons } from '@expo/vector-icons';
import { checkTotals, saveBill, type BillExtract } from '@/billsplit/BillSplitService';
import { toPaise as rupeesToPaise } from '@/format/currency';
import { formatINR } from '@/format/currency';
import { useKoshTheme } from '@/theme/theme';
import { fonts, radius, spacing, typography } from '@/theme/tokens';
import { KoshButton } from '@/components/KoshButton';

type Row = { name: string; price: string; qty: string }; // price in rupees (line total), edited as text
const rupees = (paise: number) => (paise ? String(paise / 100) : '');
const toPaise = (s: string) => { const n = rupeesToPaise(s); return Number.isFinite(n) && n >= 0 ? n : 0; };
const parseData = (d?: string): BillExtract | null => { try { return d ? JSON.parse(d) : null; } catch { return null; } };

export default function BillItemsScreen() {
  const c = useKoshTheme();
  const { uri, ocr, data } = useLocalSearchParams<{ uri: string; ocr: string; data: string }>();
  const init: BillExtract | null = parseData(data); // capture screen passes an already-validated extract (paise)
  const [rows, setRows] = useState<Row[]>(init ? init.items.map(i => ({ name: i.name, price: rupees(i.price), qty: String(i.quantity) })) : []);
  const [tax, setTax] = useState(rupees(init?.tax ?? 0));
  const [tip, setTip] = useState(rupees(init?.tip ?? 0));
  const [total, setTotal] = useState(rupees(init?.total ?? 0));
  const [saving, setSaving] = useState(false);

  const patch = (i: number, p: Partial<Row>) => setRows(rs => rs.map((r, j) => (j === i ? { ...r, ...p } : r)));
  const extract: BillExtract = {
    items: rows.filter(r => r.name.trim() && toPaise(r.price) > 0).map(r => ({ name: r.name.trim(), price: toPaise(r.price), quantity: Math.max(1, parseInt(r.qty, 10) || 1) })),
    tax: toPaise(tax), tip: toPaise(tip), total: toPaise(total),
  };
  const check = checkTotals(extract);
  const valid = extract.items.length > 0 && extract.total > 0;

  const save = async () => {
    setSaving(true);
    try {
      const bill = await saveBill(extract, uri ?? null);
      router.replace({ pathname: '/billsplit/participants', params: { billId: bill.id } });
    } catch (e) {
      console.error('bill save failed', e);
      setSaving(false);
    }
  };

  const input = [styles.input, { backgroundColor: c.surfaceContainerLow, color: c.onSurface, borderColor: c.outline }];
  const mono = [...input, { fontFamily: fonts.monetary }];
  return (
    <ScrollView style={{ backgroundColor: c.background }} contentContainerStyle={styles.root} keyboardShouldPersistTaps="handled">
      <Text style={[typography.headlineMdMobile, { color: c.onSurface }]}>Review items</Text>
      {!init && (
        <Text style={[typography.bodyLg, { color: c.onSurfaceVariant }]}>
          Items could not be extracted automatically. Add them by hand{ocr ? ' using the receipt text below' : ''}.
        </Text>
      )}
      {rows.map((r, i) => (
        <View key={i} style={styles.row}>
          <TextInput accessibilityLabel="Item name" style={[...input, { flex: 1 }]} value={r.name} onChangeText={t => patch(i, { name: t })} />
          <TextInput accessibilityLabel="Amount in rupees" placeholder="Amount" placeholderTextColor={c.onSurfaceVariant} style={[...mono, styles.num]} keyboardType="decimal-pad" value={r.price} onChangeText={t => patch(i, { price: t })} />
          <TextInput accessibilityLabel="Quantity (optional)" placeholder="Qty" placeholderTextColor={c.onSurfaceVariant} style={[...mono, styles.qty]} keyboardType="number-pad" value={r.qty} onChangeText={t => patch(i, { qty: t })} />
          <Pressable accessibilityRole="button" accessibilityLabel="Delete item" onPress={() => setRows(rs => rs.filter((_, j) => j !== i))}>
            <MaterialIcons name="delete-outline" size={24} color={c.onSurfaceVariant} />
          </Pressable>
        </View>
      ))}
      <Pressable accessibilityRole="button" onPress={() => setRows(rs => [...rs, { name: '', price: '', qty: '1' }])}>
        <Text style={[typography.bodyLgSemibold, { color: c.primary }]}>+ Add item</Text>
      </Pressable>
      {([['Tax', tax, setTax], ['Tip', tip, setTip], ['Total', total, setTotal]] as const).map(([label, v, set]) => (
        <View key={label} style={styles.row}>
          <Text style={[typography.bodyLg, { color: c.onSurface, flex: 1 }]}>{label} (₹)</Text>
          <TextInput accessibilityLabel={`${label} in rupees`} style={[...mono, styles.num]} keyboardType="decimal-pad" value={v} onChangeText={set} />
        </View>
      ))}
      {valid && !check.ok && (
        <Text accessibilityRole="alert" style={[typography.bodyLg, { color: c.warning }]}>
          Items + tax + tip add up to {formatINR(check.expected)}, but the total is {formatINR(extract.total)}. Check the amounts.
        </Text>
      )}
      <KoshButton label="Save bill" disabled={!valid || saving} onPress={save} />
      {!!ocr && (
        <View style={{ gap: spacing.stackGapSm }}>
          <Text style={[typography.labelCaps, { color: c.onSurfaceVariant }]}>RECEIPT TEXT</Text>
          <Text selectable style={[typography.bodyLg, { color: c.onSurfaceVariant }]}>{ocr}</Text>
        </View>
      )}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  root: { padding: spacing.containerPadding, gap: spacing.stackGapMd },
  row: { flexDirection: 'row', gap: spacing.stackGapSm, alignItems: 'center' },
  input: { borderWidth: 1, borderRadius: radius.control, padding: spacing.stackGapSm, fontSize: 16 },
  num: { width: 90, textAlign: 'right' },
  qty: { width: 48, textAlign: 'center' },
  save: { alignItems: 'center', padding: spacing.stackGapMd, borderRadius: radius.control },
});
