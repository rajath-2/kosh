import { useEffect, useRef, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { setNote } from '@/transactions/TransactionService';
import { BlurSheet } from '@/components/BlurSheet';
import { KoshButton } from '@/components/KoshButton';
import { KoshInput } from '@/components/KoshInput';
import { hapticLight } from '@/lib/haptics';
import { useKoshTheme } from '@/theme/theme';
import { spacing, typography } from '@/theme/tokens';

type Props = { txnId: string | null; initial: string; onClose: () => void; title?: string; label?: string; onSave?: (id: string, text: string) => Promise<void> };

/** What a transaction was actually for ("coffee powder" on an Amazon order). Saving it blank removes the note. Also reused to name a sender. */
export function NoteSheet({ txnId, initial, onClose, title = 'What was this for?', label = 'Note', onSave = setNote }: Props) {
  const c = useKoshTheme();
  const [text, setText] = useState(initial);
  const busy = useRef(false);
  useEffect(() => { if (txnId) setText(initial); }, [txnId, initial]);
  const save = async () => {
    if (busy.current) return;
    busy.current = true;
    try { await onSave(txnId!, text); hapticLight(); onClose(); }
    catch (e) { console.error('save note failed', e); }
    finally { busy.current = false; }
  };
  return (
    <BlurSheet visible={!!txnId} onClose={onClose}>
      <View style={styles.sheet}>
        <Text style={[typography.headlineMdMobile, { color: c.onSurface }]}>{title}</Text>
        <KoshInput label={label} value={text} onChangeText={setText} maxLength={120} autoFocus onSubmitEditing={save} />
        <KoshButton label="Save" onPress={save} />
      </View>
    </BlurSheet>
  );
}

const styles = StyleSheet.create({
  sheet: { padding: spacing.containerPadding, gap: spacing.stackGapMd },
});
