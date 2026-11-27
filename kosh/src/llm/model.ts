import { Directory, File, Paths } from 'expo-file-system';

// shortcut: no sha256/revision pin (resolve/main + size check only), pin a verified hash and commit revision before wider release.
export const MODEL_URL = 'https://huggingface.co/unsloth/gemma-3-1b-it-GGUF/resolve/main/gemma-3-1b-it-Q4_K_M.gguf';
// Q4_K_M 1B is ~800MB; anything much smaller is a truncated/error file.
export const MODEL_MIN_BYTES = 600 * 1024 * 1024;

const dir = () => new Directory(Paths.document, 'models');
const finalFile = () => new File(dir(), 'gemma-3-1b-it-Q4_K_M.gguf');
const tmpFile = () => new File(dir(), 'gemma-3-1b-it-Q4_K_M.gguf.part');

export function isModelReady(): boolean {
  const f = finalFile();
  return f.exists && f.size >= MODEL_MIN_BYTES;
}

export function modelPath(): string | null {
  return isModelReady() ? finalFile().uri : null;
}

// Downloads to a .part file and moves into place only after the size check, so a partial file is never "ready".
let inFlight: Promise<void> | null = null;

export function deleteModel(): void {
  for (const f of [finalFile(), tmpFile()]) if (f.exists) f.delete();
}

export function downloadModel(onProgress?: (fraction: number) => void, signal?: AbortSignal): Promise<void> {
  // Second caller shares the first download (its onProgress is not attached).
  return (inFlight ??= doDownload(onProgress, signal).finally(() => { inFlight = null; }));
}

async function doDownload(onProgress?: (fraction: number) => void, signal?: AbortSignal): Promise<void> {
  if (isModelReady()) return;
  if (!dir().exists) dir().create({ intermediates: true });
  const tmp = tmpFile();
  if (tmp.exists) tmp.delete();
  try {
    await File.downloadFileAsync(MODEL_URL, tmp, {
      signal,
      onProgress: p => { if (onProgress && p.totalBytes > 0) onProgress(p.bytesWritten / p.totalBytes); },
    });
    if (tmp.size < MODEL_MIN_BYTES) throw new Error('Downloaded model is incomplete');
    const dest = finalFile();
    if (dest.exists) dest.delete();
    await tmp.move(dest);
  } catch (e) {
    if (tmp.exists) tmp.delete();
    throw e;
  }
}
