import { isAllowedSmsSender } from './allowlists';
import { isNoise } from './NotificationListener';
import { captureService, CaptureService } from './CaptureService';
import { isSmsCaptureOn, noteCapture } from './captureSettings';

// Registered as the headless task 'ExpoSmsListenerBackground' (index.headless.ts) — the only
// consumer, so no foreground listener (it would double-ingest). Payload: { originatingAddress, body, timestamp }.
export async function handleSms(data: unknown, svc: CaptureService = captureService): Promise<void> {
  // Switched off in Settings: the static receiver still delivers SMS here, so check before reading. Fails closed.
  if (!(await isSmsCaptureOn().catch(() => false))) return;
  const m = (data ?? {}) as { originatingAddress?: unknown; body?: unknown; timestamp?: unknown };
  const sender = typeof m.originatingAddress === 'string' ? m.originatingAddress : '';
  const body = typeof m.body === 'string' ? m.body : '';
  if (!body || !(isAllowedSmsSender(sender) || await svc.isLinkedSender(sender).catch(() => false))) return;
  noteCapture('sms').catch(e => console.error('capture time save failed', e));
  if (isNoise(body)) return;
  try { await svc.ingest('sms', sender, body, typeof m.timestamp === 'number' ? m.timestamp : Date.now()); }
  catch (e) { console.error('sms ingest failed', e); } // log and return: rethrowing leaves the native headless task unfinished (wake lock held)
}
