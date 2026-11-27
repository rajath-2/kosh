import { useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';
import { router } from 'expo-router';
import { pickReceiptImage } from '@/billsplit/pickReceiptImage';
import { recognizeText } from '@/billsplit/OCRService';
import { buildItemsPrompt, EXTRACT_MAX_TOKENS, parseItemsResponse } from '@/billsplit/BillSplitService';
import { complete, release } from '@/llm/LlamaService';
import { isModelReady } from '@/llm/model';
import { useKoshTheme } from '@/theme/theme';
import { radius, spacing, typography } from '@/theme/tokens';
import { KoshButton } from '@/components/KoshButton';

export default function BillCaptureScreen() {
  const c = useKoshTheme();
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const run = async (source: 'camera' | 'gallery') => {
    setError(null);
    try {
      const uri = await pickReceiptImage(source);
      if (!uri) return;
      setBusy('Reading receipt…');
      // OCR or extraction failure must not dead-end: open the items screen for manual entry.
      let ocr = '';
      let data = '';
      try {
        ocr = await recognizeText(uri);
        if (ocr.trim() && isModelReady()) {
          setBusy('Extracting items…');
          const extract = parseItemsResponse(await complete(buildItemsPrompt(ocr), EXTRACT_MAX_TOKENS).finally(() => { release().catch(() => {}); }));
          if (extract) data = JSON.stringify(extract);
        }
      } catch (e) {
        console.error('bill extraction failed', e);
      }
      router.push({ pathname: '/billsplit/items', params: { uri, ocr, data } });
    } catch (e) {
      console.error('bill capture failed', e);
      setError('Could not open that image.');
    } finally {
      setBusy(null);
    }
  };

  return (
    <View style={[styles.root, { backgroundColor: c.background }]}>
      <Text style={[typography.headlineMdMobile, { color: c.onSurface }]}>Split a bill</Text>
      <Text style={[typography.bodyLg, { color: c.onSurfaceVariant }]}>Photograph or pick a receipt. Text is read on this device.</Text>
      {busy ? (
        <View style={styles.busy}><ActivityIndicator color={c.primary} /><Text style={[typography.bodyLg, { color: c.onSurface }]}>{busy}</Text></View>
      ) : (
        <>
          <KoshButton label="Take photo" onPress={() => run('camera')} />
          <KoshButton label="Choose from gallery" tonal onPress={() => run('gallery')} />
        </>
      )}
      {error && <Text accessibilityRole="alert" style={[typography.bodyLg, { color: c.error }]}>{error}</Text>}
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, padding: spacing.containerPadding, gap: spacing.stackGapMd, justifyContent: 'center' },
  btn: { alignItems: 'center', padding: spacing.stackGapMd, borderRadius: radius.control },
  busy: { flexDirection: 'row', gap: spacing.stackGapMd, alignItems: 'center' },
});
