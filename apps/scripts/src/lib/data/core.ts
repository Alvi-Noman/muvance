import { and, eq } from 'drizzle-orm';
import { getDb, schema } from '@/db';
import type { Ctx } from '@/lib/session';

export class NotFoundError extends Error {
  constructor(what = 'Not found') {
    super(what);
  }
}

/** The product, only if it belongs to the caller's workspace. */
export async function ownProduct(ctx: Ctx, productId: string) {
  const db = await getDb();
  const [row] = await db
    .select({ product: schema.product, client: schema.client })
    .from(schema.product)
    .innerJoin(schema.client, eq(schema.client.id, schema.product.clientId))
    .where(and(eq(schema.product.id, productId), eq(schema.product.workspaceId, ctx.workspaceId)));
  if (!row) throw new NotFoundError('Product not found');
  return row;
}

export async function ownClient(ctx: Ctx, clientId: string) {
  const db = await getDb();
  const [row] = await db
    .select()
    .from(schema.client)
    .where(and(eq(schema.client.id, clientId), eq(schema.client.workspaceId, ctx.workspaceId)));
  if (!row) throw new NotFoundError('Client not found');
  return row;
}

export async function ownAngle(ctx: Ctx, angleId: string) {
  const db = await getDb();
  const [row] = await db
    .select()
    .from(schema.angle)
    .where(and(eq(schema.angle.id, angleId), eq(schema.angle.workspaceId, ctx.workspaceId)));
  if (!row) throw new NotFoundError('Angle not found');
  return row;
}

export async function ownBase(ctx: Ctx, baseId: string) {
  const db = await getDb();
  const [row] = await db
    .select()
    .from(schema.base)
    .where(and(eq(schema.base.id, baseId), eq(schema.base.workspaceId, ctx.workspaceId)));
  if (!row) throw new NotFoundError('Base not found');
  return row;
}

export async function ownVideoTest(ctx: Ctx, id: string) {
  const db = await getDb();
  const [row] = await db
    .select()
    .from(schema.videoTest)
    .where(and(eq(schema.videoTest.id, id), eq(schema.videoTest.workspaceId, ctx.workspaceId)));
  if (!row) throw new NotFoundError('Video test not found');
  return row;
}

export async function ownWinningScript(ctx: Ctx, id: string) {
  const db = await getDb();
  const [row] = await db
    .select()
    .from(schema.winningScript)
    .where(
      and(eq(schema.winningScript.id, id), eq(schema.winningScript.workspaceId, ctx.workspaceId)),
    );
  if (!row) throw new NotFoundError('Script not found');
  return row;
}

export async function ownVariation(ctx: Ctx, id: string) {
  const db = await getDb();
  const [row] = await db
    .select()
    .from(schema.scriptVariation)
    .where(
      and(
        eq(schema.scriptVariation.id, id),
        eq(schema.scriptVariation.workspaceId, ctx.workspaceId),
      ),
    );
  if (!row) throw new NotFoundError('Variation not found');
  return row;
}
