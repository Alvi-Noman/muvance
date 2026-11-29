import { and, desc, eq, gte, sql } from 'drizzle-orm';
import { getDb, schema } from '@/db';
import type { Ctx } from '@/lib/session';

/** AI usage in the last 30 days, by kind and by client. */
export async function usageSummary(ctx: Ctx) {
  const db = await getDb();
  const since = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000);
  const where = and(
    eq(schema.generationRun.workspaceId, ctx.workspaceId),
    gte(schema.generationRun.createdAt, since),
  );
  const byKind = await db
    .select({
      kind: schema.generationRun.kind,
      runs: sql<number>`count(*)::int`,
      cost: sql<number>`coalesce(sum(${schema.generationRun.costUsd}), 0)::float`,
      tokens: sql<number>`coalesce(sum(${schema.generationRun.inputTokens} + ${schema.generationRun.outputTokens}), 0)::int`,
    })
    .from(schema.generationRun)
    .where(where)
    .groupBy(schema.generationRun.kind);
  const byClient = await db
    .select({
      client: schema.client.name,
      cost: sql<number>`coalesce(sum(${schema.generationRun.costUsd}), 0)::float`,
    })
    .from(schema.generationRun)
    .innerJoin(schema.product, eq(schema.product.id, schema.generationRun.productId))
    .innerJoin(schema.client, eq(schema.client.id, schema.product.clientId))
    .where(where)
    .groupBy(schema.client.name)
    .orderBy(desc(sql`sum(${schema.generationRun.costUsd})`));
  const [errors] = await db
    .select({ n: sql<number>`count(*)::int` })
    .from(schema.generationRun)
    .where(and(where, eq(schema.generationRun.status, 'error')));
  return { byKind, byClient, errors: errors?.n ?? 0 };
}
