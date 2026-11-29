import { z } from 'zod';
import { route } from '@/lib/api';
import { regenerateBaseRow } from '@/lib/generate';

export const dynamic = 'force-dynamic';
export const maxDuration = 120;

export const POST = route(
  z.object({
    baseId: z.string(),
    section: z.enum(['base', 'outro']),
    index: z.number().int().min(0),
    note: z.string().max(1000).optional(),
  }),
  async (ctx, { baseId, section, index, note }) => {
    const out = await regenerateBaseRow(ctx, baseId, section, index, note);
    return Response.json(out);
  },
);
