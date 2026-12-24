import type Transaction from '@/db/models/Transaction';
import { sourceKey } from './learnedTemplates';

// capture_sources: one "<source key>|<text hash>" line per capture merged into a row, so any number of copies of one
// payment (bank-app notification, UPI-app notification, SMS) become one row. Hash: djb2, compared only within one source.
const textHash = (s: string) => { let h = 5381; for (let i = 0; i < s.length; i++) h = ((h << 5) + h + s.charCodeAt(i)) | 0; return (h >>> 0).toString(36); };
export const srcId = (channel: string, source: string) => `${channel}:${sourceKey(channel, source)}`;
export const captureEntry = (channel: string, source: string, text: string) => `${srcId(channel, source)}|${textHash(text)}`;
export const entriesOf = (t: Transaction) => t.captureSources?.split('\n') ?? [`${srcId(t.captureChannel, t.sourcePackage)}|`];

/** Extra capture_sources lines, not messages. SPLIT: the user split this row off, so it is never merged again. COUNTED: earlier balance adjustments already allow for it. */
export const SPLIT = 'split|', COUNTED = 'counted|';

/** Entries that identify the exact messages behind a row; rows from before capture_sources existed are hashed from their text. */
export const exactEntriesOf = (t: Transaction) => t.captureSources?.split('\n') ?? [captureEntry(t.captureChannel, t.sourcePackage, t.rawCaptureText)];
