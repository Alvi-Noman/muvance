import { z } from 'zod';
import { ndjson } from '@/lib/ai/stream';
import { route } from '@/lib/api';
import { ownProduct } from '@/lib/data/core';
import { generateAngles } from '@/lib/generate';
import { takeGenerationSlot } from '@/lib/ratelimit';

export const dynamic = 'force-dynamic';
export const maxDuration = 300;

export const POST = route(
  z.object({ productId: z.string(), count: z.union([z.literal(2), z.literal(4), z.literal(6)]) }),
  async (ctx, { productId, count }) => {
    await ownProduct(ctx, productId);
    // Check the limit before starting the stream, so the error is a normal response.
    takeGenerationSlot(ctx.userId, 0);
    return ndjson(async (send) => {
      const out = await generateAngles(
        ctx,
        productId,
        count,
        (items) => send({ type: 'partial', items }),
        (message) => send({ type: 'status', message }),
      );
      send({ type: 'done', data: out });
    });
  },
);
