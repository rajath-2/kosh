import { useState } from 'react';
import { Text } from 'react-native';
import { useDatabase } from '@/db/provider';
import { enableSmsCapture } from '@/capture/enableSmsCapture';
import { importPastSms } from '@/capture/smsInbox';
import { ActionSheet } from '@/components/ActionSheet';
import { KoshButton } from '@/components/KoshButton';
import { scheduleBillReminders } from '@/reminders/billReminders';
import { useKoshTheme } from '@/theme/theme';
import { typography } from '@/theme/tokens';

const RANGES = [{ days: 30, label: 'Last 30 days' }, { days: 90, label: 'Last 3 months' }, { days: 180, label: 'Last 6 months' }, { days: 365, label: 'Last year' }];
const plural = (n: number, one: string) => `${n} ${one}${n === 1 ? '' : 's'}`;

/** Reads bank SMS already on the phone into Kosh. Repeating it is safe: nothing is added twice. */
export function ImportSmsButton() {
  const c = useKoshTheme();
  const db = useDatabase();
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const run = async (days: number) => {
    setBusy(true); setMsg(null);
    try {
      if (!(await enableSmsCapture())) { setMsg('Allow SMS access to import.'); return; }
      const { added, toFill, unread } = await importPastSms(days, db);
      if (added) await scheduleBillReminders(db);
      setMsg([
        added ? `${plural(added, 'transaction')} added.` : toFill ? '' : 'Nothing new to add.',
        toFill ? `${plural(toFill, 'message')} in a new format: fill in ${toFill === 1 ? 'it' : 'one'} under Needs review in History, and Kosh learns the rest like it.` : '',
        unread ? `${plural(unread, 'more message')} left out. Import again after that to get them.` : '',
      ].filter(Boolean).join(' '));
    } catch (e) { console.error('sms import failed', e); setMsg('Could not read your SMS. Please try again.'); }
    finally { setBusy(false); }
  };
  return (
    <>
      <KoshButton compact tonal label={busy ? 'Importing…' : 'Import past bank SMS'} disabled={busy} onPress={() => setOpen(true)} />
      {msg && <Text accessibilityRole="alert" style={[typography.bodyLg, { color: c.onSurface }]}>{msg}</Text>}
      <ActionSheet title="Import from how far back?" onClose={() => setOpen(false)}
        actions={open ? RANGES.map(r => ({ label: r.label, icon: 'sms' as const, onPress: () => { run(r.days); } })) : null} />
    </>
  );
}
