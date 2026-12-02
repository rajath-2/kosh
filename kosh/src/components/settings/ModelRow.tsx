import { useEffect, useState, useSyncExternalStore } from 'react';
import { Switch, Text, View } from 'react-native';
import { isAiFeatureOn, setAiFeatureOn, type AiFeature } from '@/llm/aiFeatures';
import { _clearInsightCache } from '@/insights/InsightService';
import { styles, switchColors } from './common';
import { useKoshTheme } from '@/theme/theme';
import { spacing, typography } from '@/theme/tokens';
import { deleteModel } from '@/llm/model';
import { cancelDownload, getDownloadState, startDownload, subscribeDownload, markModelDeleted } from '@/llm/modelDownload';
import { KoshButton } from '@/components/KoshButton';

// What each switch does, and what happens when it's off. Each is independent.
const FEATURES: Record<AiFeature, { title: string; off: string }> = {
  readMessages: { title: 'Read new bank message formats', off: "Off: messages Kosh can't read wait for you to fill in" },
  categorize: { title: 'Suggest categories', off: 'Off: you pick categories; ones you taught Kosh still apply' },
  insights: { title: 'Write Trends insights', off: 'Off: Trends shows a plain factual line' },
};

export function ModelRow() {
  const c = useKoshTheme();
  const { progress, error, ready } = useSyncExternalStore(subscribeDownload, getDownloadState);
  const [delError, setDelError] = useState<string | null>(null);
  const [on, setOn] = useState<Record<AiFeature, boolean>>({ readMessages: true, categorize: true, insights: true });
  useEffect(() => {
    for (const f of Object.keys(FEATURES) as AiFeature[]) isAiFeatureOn(f).then(v => setOn(o => ({ ...o, [f]: v }))).catch(e => console.error('AI setting read failed', e));
  }, []);
  const toggle = (f: AiFeature, v: boolean) => {
    setOn(o => ({ ...o, [f]: v }));
    setAiFeatureOn(f, v).catch(e => console.error('AI setting save failed', e));
    if (f === 'insights') _clearInsightCache(); // Trends shows the new choice next time it opens
  };
  const start = async () => { setDelError(null); await startDownload(); };
  const remove = async () => {
    setDelError(null);
    try {
      // Releases the loaded context first so the file isn't in use.
      await (await import('@/llm/LlamaService')).release();
      deleteModel(); markModelDeleted();
    } catch (e) { console.error('model delete failed', e); setDelError(e instanceof Error ? e.message : 'Could not delete the model'); }
  };
  const downloading = progress !== null;
  const status = ready ? 'Downloaded' : downloading ? `Downloading ${Math.round(progress * 100)}%` : 'Not downloaded';
  const err = error ?? delError;
  return (
    <View style={{ gap: spacing.stackGapSm }}>
      <Text style={[typography.labelCaps, { color: c.onSurfaceVariant }]}>LLM MODEL</Text>
      <Text style={[typography.bodyLg, { color: c.onSurface }]}>{status}</Text>
      {!ready && <Text style={[typography.bodyLg, { color: c.onSurfaceVariant }]}>Gemma 3 1B, about 800 MB. Use Wi-Fi. Runs fully on-device. Keeps downloading if you leave this screen.</Text>}
      {err && <Text style={[typography.bodyLg, { color: c.error }]}>{err}</Text>}
      {ready && <Text style={[typography.labelCaps, { color: c.onSurfaceVariant, marginTop: spacing.stackGapSm }]}>AI FEATURES</Text>}
      {ready && (Object.keys(FEATURES) as AiFeature[]).map(f => (
        <View key={f} style={[styles.row, { backgroundColor: c.surfaceContainer }]}>
          <View style={styles.rowLabel}>
            <Text style={[typography.bodyLg, { color: c.onSurface }]}>{FEATURES[f].title}</Text>
            <Text style={[typography.bodyLg, { color: c.onSurfaceVariant }]}>{FEATURES[f].off}</Text>
          </View>
          <Switch {...switchColors(c, on[f])} value={on[f]} onValueChange={v => toggle(f, v)} accessibilityLabel={FEATURES[f].title} />
        </View>
      ))}
      {ready && <KoshButton compact tonal label="Delete / re-download" onPress={remove} />}
      {!ready && !downloading && <KoshButton compact tonal label="Download model" onPress={start} />}
      {downloading && <KoshButton compact tonal label="Cancel download" onPress={cancelDownload} />}
    </View>
  );
}
