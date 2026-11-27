import { initLlama, type LlamaContext } from 'llama.rn';
import { modelPath } from './model';
import { buildCategorizationPrompt, candidateNames, parseCategorizationResponse, type CategorizationResponse } from './prompt';

const CTX = { n_ctx: 2048, n_threads: 4, n_gpu_layers: 0 };
const GEN = { temperature: 0.1, top_p: 0.9 };

let ctx: LlamaContext | null = null;
let loading: Promise<LlamaContext> | null = null;
// A llama context is not reentrant: chain completions one at a time.
let queue: Promise<unknown> = Promise.resolve();

async function getContext(): Promise<LlamaContext> {
  if (ctx) return ctx;
  if (!loading) {
    const path = modelPath();
    if (!path) throw new Error('LLM model not downloaded');
    loading = initLlama({ model: path, ...CTX })
      .then(c => (ctx = c))
      .finally(() => { loading = null; });
  }
  return loading;
}

/** Frees the ~800MB context. Queued behind in-flight completions so none is cut off; the next complete() re-inits lazily. */
export function release(): Promise<void> {
  const run = async () => {
    const c = ctx ?? (loading ? await loading.catch(() => null) : null);
    ctx = null;
    if (c) await c.release();
  };
  const p = queue.then(run, run);
  queue = p.catch(() => {});
  return p;
}

// Generic single-turn completion (chat template applied via `messages`). Reused by categorization and later tasks.
export function complete(prompt: string, nPredict = 64): Promise<string> {
  const run = async () => {
    const c = await getContext();
    const out = await c.completion({ messages: [{ role: 'user', content: prompt }], n_predict: nPredict, ...GEN });
    return out.text ?? '';
  };
  const p = queue.then(run, run);
  queue = p.catch(() => {});
  return p;
}

export async function categorize(
  args: Parameters<typeof buildCategorizationPrompt>[0],
): Promise<CategorizationResponse | null> {
  const names = candidateNames(args.categories);
  if (names.length === 0) return null;
  return parseCategorizationResponse(await complete(buildCategorizationPrompt(args)), names);
}
