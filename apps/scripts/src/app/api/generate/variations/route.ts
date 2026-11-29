import { z } from 'zod';
import { ndjson } from '@/lib/ai/stream';
import { route } from '@/lib/api';
import { ownWinningScript } from '@/lib/data/core';
import { generateVariations } from '@/lib/generate';

export const dynamic = 'force-dynamic';
export const maxDuration = 300;

export const POST = route(
  z.object({
    winningScriptId: z.string(),
    constraints: z.string().max(2000).default(''),
    formats: z
      .array(
        z.object({
          formatId: z.number().int(),
          extraInputs: z.record(z.string(), z.string().max(8000)).default({}),
        }),
      )
      .min(1)
      .max(12),
  }),
  async (ctx, input) => {
    await ownWinningScript(ctx, input.winningScriptId);
    return ndjson(async (send) => {
      const out = await generateVariations(
        ctx,
        input.winningScriptId,
        input.formats,
        input.constraints,
        (formatId, variation, usage) =>
          send({ type: 'partial', label: String(formatId), items: [{ variation, usage }] }),
        (formatId, message) => send({ type: 'status', message: `${formatId}:${message}` }),
      );
      send({ type: 'done', data: out });
    });
  },
);
