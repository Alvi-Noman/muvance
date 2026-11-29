import { z } from 'zod';
import { completeArrayItems, ndjson } from '@/lib/ai/stream';
import { route } from '@/lib/api';
import { ownProduct } from '@/lib/data/core';
import { generateBase } from '@/lib/generate';

export const dynamic = 'force-dynamic';
export const maxDuration = 300;

export const POST = route(
  z.object({ productId: z.string(), alternative: z.boolean().default(false) }),
  async (ctx, { productId, alternative }) => {
    await ownProduct(ctx, productId);
    return ndjson(async (send) => {
      const out = await generateBase(ctx, productId, alternative, (text) =>
        send({ type: 'partial', items: completeArrayItems(text, 'baseRows') }),
      );
      send({ type: 'done', data: out });
    });
  },
);
