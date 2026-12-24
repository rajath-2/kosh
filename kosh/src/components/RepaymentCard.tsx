import { useEffect, useState } from 'react';
import { Text, View } from 'react-native';
import { Q } from '@nozbe/watermelondb';
import { useDatabase } from '@/db/provider';
import type Contact from '@/db/models/Contact';
import type Transaction from '@/db/models/Transaction';
import { useReceivables } from '@/hooks/useReceivables';
import { applyRepayment, declineRepayment, matchPerson } from '@/receivables/RepaymentService';
import { systemCategoryId } from '@/transfers/TransferService';
import { KoshButton } from '@/components/KoshButton';
import { formatINR } from '@/format/currency';
import { hapticSuccess } from '@/lib/haptics';
import { useKoshTheme } from '@/theme/theme';
import { radius, spacing, typography } from '@/theme/tokens';

const RECENT_MS = 30 * 24 * 60 * 60 * 1000;
const short = (p: number) => formatINR(p).replace(/\.00$/, '');

/** Home prompt when someone who owes the user sends money: record it as a repayment, or leave it as income. One at a time. */
export function RepaymentCard() {
  const c = useKoshTheme();
  const db = useDatabase();
  const owed = useReceivables();
  const [credits, setCredits] = useState<Transaction[]>([]);
  const [contacts, setContacts] = useState<Contact[]>([]);
  const waiting = !!owed?.some(r => !r.iOwe && !r.settledAt);
  useEffect(() => {
    if (!waiting) { setCredits([]); return; }
    let sub: { unsubscribe: () => void } | undefined, live = true;
    systemCategoryId('money_received', db).then(id => {
      if (!live) return;
      sub = db.get<Transaction>('transactions').query(Q.where('category_id', id), Q.where('repayment', null),
        Q.where('occurred_at', Q.gte(Date.now() - RECENT_MS)), Q.sortBy('occurred_at', Q.desc))
        .observeWithColumns(['merchant_raw', 'amount', 'category_id', 'repayment']).subscribe(setCredits);
    }).catch(e => console.error('repayment lookup failed', e));
    const people = db.get<Contact>('contacts').query().observeWithColumns(['vpa_or_account_ref']).subscribe(setContacts);
    return () => { live = false; sub?.unsubscribe(); people.unsubscribe(); };
  }, [db, waiting]);

  const hit = credits.map(txn => {
    // Only money that came after the debt: an older payment can't be paying it back.
    const person = matchPerson(txn, (owed ?? []).filter(r => r.createdAt <= txn.occurredAt), contacts);
    return person && { txn, person };
  }).find(x => !!x);
  if (!hit) return null;
  const { txn, person } = hit;
  const act = (run: Promise<unknown>) => { run.then(hapticSuccess, e => console.error('repayment action failed', e)); };
  return (
    <View style={{ padding: spacing.stackGapMd, gap: spacing.stackGapSm, borderRadius: radius.control, backgroundColor: c.surfaceContainer }}>
      <Text style={[typography.bodyLgSemibold, { color: c.onSurface }]}>{person.name} sent you {short(txn.amount)}</Text>
      <Text style={[typography.bodyLg, { color: c.onSurfaceVariant }]}>They owe you {short(person.outstanding)}. Is this them paying you back?</Text>
      <View style={{ flexDirection: 'row', gap: spacing.stackGapSm }}>
        <KoshButton compact label="Yes, repayment" onPress={() => act(applyRepayment(txn.id, person.personKey, db))} />
        <KoshButton compact tonal label="No" onPress={() => act(declineRepayment(txn.id, db))} />
      </View>
    </View>
  );
}
