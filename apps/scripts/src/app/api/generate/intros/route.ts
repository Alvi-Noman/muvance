import { z } from 'zod';
import { ndjson } from '@/lib/ai/stream';
import { route } from '@/lib/api';
import { ownVideoTest } from '@/lib/data/core';
import { generateIntros } from '@/lib/generate';

export const dynamic = 'force-dynamic';
export const maxDuration = 300;

export const POST = route(
  z.object({ videoTestId: z.string(), itemId: z.string().optional() }),
  async (ctx, { videoTestId, itemId }) => {
    await ownVideoTest(ctx, videoTestId);
    return ndjson(async (send) => {
      const out = await generateIntros(ctx, videoTestId, itemId, (items) =>
        send({ type: 'partial', items }),
      );
      send({ type: 'done', data: out });
    });
  },
);
