import { z } from 'zod';
import { NotFoundError } from '@/lib/data/core';
import { RateLimitError } from '@/lib/ratelimit';
import { AuthError, ctxOrThrow, type Ctx } from '@/lib/session';

/** JSON route handler: signed in, parsed body, errors as { error }. */
export function route<T extends z.ZodType>(
  body: T,
  fn: (ctx: Ctx, input: z.infer<T>) => Promise<Response>,
) {
  return async (req: Request) => {
    try {
      const ctx = await ctxOrThrow();
      const input = body.parse(await req.json().catch(() => ({})));
      return await fn(ctx, input);
    } catch (err) {
      return errorResponse(err);
    }
  };
}

export function errorResponse(err: unknown) {
  if (err instanceof AuthError)
    return Response.json({ error: err.message }, { status: err.status });
  if (err instanceof NotFoundError) return Response.json({ error: err.message }, { status: 404 });
  if (err instanceof RateLimitError) return Response.json({ error: err.message }, { status: 429 });
  if (err instanceof z.ZodError) {
    return Response.json({ error: err.issues[0]?.message ?? 'Invalid input' }, { status: 400 });
  }
  return Response.json(
    { error: err instanceof Error ? err.message : 'Something went wrong' },
    { status: 500 },
  );
}
