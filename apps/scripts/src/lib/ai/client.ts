import Anthropic from '@anthropic-ai/sdk';
import { zodOutputFormat } from '@anthropic-ai/sdk/helpers/zod';
import { eq } from 'drizzle-orm';
import type { z } from 'zod';
import { getDb, schema } from '@/db';
import type { Ctx } from '@/lib/session';
import { takeGenerationSlot } from '@/lib/ratelimit';

export const MODEL = () => process.env.ANTHROPIC_MODEL || 'claude-sonnet-5-5';
export const MODEL_FAST = () => process.env.ANTHROPIC_MODEL_FAST || 'claude-haiku-5-5';

/** $ per million tokens: [input, output, cache read]. */
const PRICES: Record<string, [number, number, number]> = {
  'claude-sonnet-5-5': [2, 10, 0.1],
  'claude-opus-5-5': [4, 20, 0.2],
  'claude-haiku-5-5': [0.1, 0.5, 0.01],
};

// Models that accept the server-side refusal fallback ("default" routes by category).
const FALLBACK_MODELS = new Set(['claude-sonnet-5-5', 'claude-opus-5-5']);

let client: Anthropic | undefined;
function anthropic() {
  if (!process.env.ANTHROPIC_API_KEY) {
    throw new GenerationError(
      'The Claude API key is not set on the server (ANTHROPIC_API_KEY). See the README.',
    );
  }
  client ??= new Anthropic({ maxRetries: 3, timeout: 5 * 60 * 1000 });
  return client;
}

export class GenerationError extends Error {}

export type PromptModule<T extends z.ZodType> = {
  PROMPT_VERSION: string;
  kind: (typeof schema.runKindEnum.enumValues)[number];
  schema: T;
};

export type Usage = { inputTokens: number; outputTokens: number; costUsd: number; model: string };

export function costOf(
  model: string,
  u: {
    input_tokens: number;
    output_tokens: number;
    cache_read_input_tokens?: number | null;
    cache_creation_input_tokens?: number | null;
  },
) {
  const [pin, pout, pcache] = PRICES[model] ?? [0, 0, 0];
  const cacheRead = u.cache_read_input_tokens ?? 0;
  const cacheWrite = u.cache_creation_input_tokens ?? 0;
  return (
    (u.input_tokens * pin + cacheWrite * pin * 1.25 + cacheRead * pcache + u.output_tokens * pout) /
    1_000_000
  );
}

/**
 * One structured generation: streams from Claude, checks the JSON against the prompt's schema
 * (plus an optional extra check), retries once with the problem explained, and logs the run.
 */
export async function generate<T extends z.ZodType>(opts: {
  ctx: Ctx;
  productId: string | null;
  prompt: PromptModule<T>;
  system: string;
  user: string;
  input: unknown;
  model?: string;
  effort?: 'low' | 'medium' | 'high';
  maxTokens?: number;
  check?: (value: z.infer<T>) => string | null;
  onText?: (soFar: string) => void;
  /** Already counted against the rate limit (parallel batches). */
  skipRateLimit?: boolean;
}): Promise<{ value: z.infer<T>; runId: string; usage: Usage }> {
  if (!opts.skipRateLimit) takeGenerationSlot(opts.ctx.userId);
  const model = opts.model ?? MODEL();
  const db = await getDb();
  const [run] = await db
    .insert(schema.generationRun)
    .values({
      workspaceId: opts.ctx.workspaceId,
      productId: opts.productId,
      userId: opts.ctx.userId,
      kind: opts.prompt.kind,
      model,
      promptVersion: opts.prompt.PROMPT_VERSION,
      input: opts.input as object,
      status: 'running',
    })
    .returning({ id: schema.generationRun.id });
  const runId = run!.id;

  let inputTokens = 0;
  let outputTokens = 0;
  let costUsd = 0;
  const messages: Anthropic.Beta.BetaMessageParam[] = [{ role: 'user', content: opts.user }];

  try {
    for (let attempt = 0; attempt < 2; attempt++) {
      const stream = anthropic().beta.messages.stream({
        model,
        max_tokens: opts.maxTokens ?? 32000,
        system: opts.system,
        messages,
        output_config: {
          effort: opts.effort ?? 'medium',
          format: zodOutputFormat(opts.prompt.schema) as Anthropic.Beta.BetaJSONOutputFormat,
        },
        ...(FALLBACK_MODELS.has(model)
          ? { betas: ['server-side-fallback-2026-07-01'], fallbacks: 'default' as const }
          : {}),
      });
      let text = '';
      if (opts.onText) {
        stream.on('text', (delta) => {
          text += delta;
          opts.onText!(text);
        });
      }
      const msg = await stream.finalMessage();
      inputTokens += msg.usage.input_tokens + (msg.usage.cache_read_input_tokens ?? 0);
      outputTokens += msg.usage.output_tokens;
      costUsd += costOf(msg.model || model, msg.usage);

      if (msg.stop_reason === 'refusal') {
        throw new GenerationError(
          'Claude declined this request. Try rewording the brief or inputs.',
        );
      }
      if (msg.stop_reason === 'max_tokens') {
        throw new GenerationError('The answer was too long and got cut off. Try again.');
      }
      const out = msg.content
        .filter((b): b is Anthropic.Beta.BetaTextBlock => b.type === 'text')
        .map((b) => b.text)
        .join('');

      let problem: string | null = null;
      let value: z.infer<T> | undefined;
      try {
        const parsed = opts.prompt.schema.safeParse(JSON.parse(out));
        if (parsed.success) {
          value = parsed.data;
          problem = opts.check?.(value) ?? null;
        } else {
          problem = parsed.error.issues
            .slice(0, 8)
            .map((i) => `${i.path.join('.')}: ${i.message}`)
            .join('; ');
        }
      } catch {
        problem = 'The output was not valid JSON.';
      }

      if (!problem && value !== undefined) {
        await db
          .update(schema.generationRun)
          .set({
            output: value as object,
            inputTokens,
            outputTokens,
            costUsd: costUsd.toFixed(6),
            status: 'ok',
            error: attempt ? 'retried once' : null,
          })
          .where(eq(schema.generationRun.id, runId));
        return { value, runId, usage: { inputTokens, outputTokens, costUsd, model } };
      }
      if (attempt === 1) throw new GenerationError(`The answer didn't pass checks: ${problem}`);
      messages.push(
        { role: 'assistant', content: out || '(empty)' },
        {
          role: 'user',
          content: `Your previous answer failed validation: ${problem}\nReturn the complete corrected answer in the same JSON format.`,
        },
      );
    }
    throw new GenerationError('Generation failed');
  } catch (err) {
    const message =
      err instanceof GenerationError
        ? err.message
        : err instanceof Anthropic.AuthenticationError
          ? 'The Claude API key was rejected. Check ANTHROPIC_API_KEY on the server.'
          : err instanceof Anthropic.RateLimitError
            ? 'Claude is rate limiting this account right now. Try again in a minute.'
            : err instanceof Anthropic.APIError && err.status === 400 && /credit/i.test(err.message)
              ? 'Your Claude API credit balance is too low. Add credits at platform.claude.com.'
              : err instanceof Anthropic.APIError
                ? `Claude API error (${err.status}): ${err.message}`
                : err instanceof Error
                  ? err.message
                  : 'Generation failed';
    await db
      .update(schema.generationRun)
      .set({
        status: 'error',
        error: message,
        inputTokens,
        outputTokens,
        costUsd: costUsd.toFixed(6),
      })
      .where(eq(schema.generationRun.id, runId));
    throw new GenerationError(message);
  }
}
