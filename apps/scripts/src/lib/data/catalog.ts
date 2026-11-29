import { and, desc, eq, ilike, inArray, isNull, max, sql } from 'drizzle-orm';
import { getDb, schema } from '@/db';
import type { Product } from '@/lib/brief';
import type { Ctx } from '@/lib/session';
import { ownClient, ownProduct } from './core';

// ---------- Clients ----------

export async function listClients(ctx: Ctx, q?: string) {
  const db = await getDb();
  const clients = await db
    .select()
    .from(schema.client)
    .where(
      and(
        eq(schema.client.workspaceId, ctx.workspaceId),
        isNull(schema.client.archivedAt),
        q?.trim() ? ilike(schema.client.name, `%${q.trim()}%`) : undefined,
      ),
    )
    .orderBy(schema.client.name);
  if (!clients.length) return [];
  const ids = clients.map((c) => c.id);
  const counts = await db
    .select({
      clientId: schema.product.clientId,
      n: sql<number>`count(*)::int`,
      last: max(schema.product.updatedAt),
    })
    .from(schema.product)
    .where(and(inArray(schema.product.clientId, ids), isNull(schema.product.archivedAt)))
    .groupBy(schema.product.clientId);
  const lastAngle = await db
    .select({ clientId: schema.product.clientId, last: max(schema.angle.updatedAt) })
    .from(schema.angle)
    .innerJoin(schema.product, eq(schema.product.id, schema.angle.productId))
    .where(inArray(schema.product.clientId, ids))
    .groupBy(schema.product.clientId);
  return clients.map((c) => {
    const pc = counts.find((x) => x.clientId === c.id);
    const la = lastAngle.find((x) => x.clientId === c.id);
    const dates = [c.createdAt, pc?.last, la?.last].filter(Boolean) as Date[];
    return {
      ...c,
      productCount: pc?.n ?? 0,
      lastActivity: new Date(Math.max(...dates.map((d) => new Date(d).getTime()))),
    };
  });
}

export async function getClientWithProducts(ctx: Ctx, clientId: string) {
  const c = await ownClient(ctx, clientId);
  const db = await getDb();
  const products = await db
    .select()
    .from(schema.product)
    .where(and(eq(schema.product.clientId, c.id), isNull(schema.product.archivedAt)))
    .orderBy(desc(schema.product.updatedAt));
  return { client: c, products };
}

export async function createClient(ctx: Ctx, name: string, notes = '') {
  const db = await getDb();
  const [c] = await db
    .insert(schema.client)
    .values({ workspaceId: ctx.workspaceId, name: name.trim(), notes })
    .returning();
  return c!;
}

export async function updateClient(
  ctx: Ctx,
  clientId: string,
  patch: { name?: string; notes?: string },
) {
  await ownClient(ctx, clientId);
  const db = await getDb();
  await db
    .update(schema.client)
    .set({
      ...(patch.name?.trim() ? { name: patch.name.trim() } : {}),
      ...(patch.notes !== undefined ? { notes: patch.notes } : {}),
    })
    .where(eq(schema.client.id, clientId));
}

export async function archiveClient(ctx: Ctx, clientId: string) {
  await ownClient(ctx, clientId);
  const db = await getDb();
  await db
    .update(schema.client)
    .set({ archivedAt: new Date() })
    .where(eq(schema.client.id, clientId));
}

// ---------- Products ----------

export async function createProduct(
  ctx: Ctx,
  clientId: string,
  input: Pick<Product, 'name' | 'businessType' | 'competitionLevel'>,
) {
  await ownClient(ctx, clientId);
  const db = await getDb();
  const [p] = await db
    .insert(schema.product)
    .values({ workspaceId: ctx.workspaceId, clientId, ...input, name: input.name.trim() })
    .returning();
  return p!;
}

export type BriefPatch = Partial<
  Omit<Product, 'id' | 'workspaceId' | 'clientId' | 'createdAt' | 'updatedAt' | 'archivedAt'>
>;

export async function updateBrief(ctx: Ctx, productId: string, patch: BriefPatch) {
  await ownProduct(ctx, productId);
  const db = await getDb();
  const [p] = await db
    .update(schema.product)
    .set({ ...patch, updatedAt: new Date() })
    .where(eq(schema.product.id, productId))
    .returning();
  return p!;
}

export async function archiveProduct(ctx: Ctx, productId: string) {
  await ownProduct(ctx, productId);
  const db = await getDb();
  await db
    .update(schema.product)
    .set({ archivedAt: new Date() })
    .where(eq(schema.product.id, productId));
}

export async function listAllProducts(ctx: Ctx) {
  const db = await getDb();
  return db
    .select({ product: schema.product, client: schema.client })
    .from(schema.product)
    .innerJoin(schema.client, eq(schema.client.id, schema.product.clientId))
    .where(
      and(
        eq(schema.product.workspaceId, ctx.workspaceId),
        isNull(schema.product.archivedAt),
        isNull(schema.client.archivedAt),
      ),
    )
    .orderBy(schema.client.name, schema.product.name);
}
