import { and, asc, desc, eq, inArray, ne } from 'drizzle-orm';
import { getDb, schema } from '@/db';
import { todayDhaka } from '@/lib/dates';
import type { Ctx } from '@/lib/session';
import { ownAngle, ownProduct } from './core';

export type Angle = typeof schema.angle.$inferSelect;
export type AngleStatus = Angle['status'];

export const ANGLE_STATUSES: { value: AngleStatus; label: string }[] = [
  { value: 'idea', label: 'Idea' },
  { value: 'in_graphic_test', label: 'In graphic test' },
  { value: 'daily_winner', label: 'Daily winner' },
  { value: 'lost', label: 'Lost' },
  { value: 'in_video_test', label: 'In video test' },
  { value: 'winning_hook', label: 'Winning hook' },
  { value: 'video_lost', label: 'Video lost' },
  { value: 'archived', label: 'Archived' },
];

export async function listAngles(ctx: Ctx, productId: string) {
  await ownProduct(ctx, productId);
  const db = await getDb();
  return db
    .select()
    .from(schema.angle)
    .where(
      and(eq(schema.angle.productId, productId), eq(schema.angle.workspaceId, ctx.workspaceId)),
    )
    .orderBy(desc(schema.angle.createdAt));
}

/** Every angle the product has ever had, as "name — one-liner" (for "never repeat"). */
export async function angleHistory(ctx: Ctx, productId: string) {
  const db = await getDb();
  const rows = await db
    .select({
      name: schema.angle.name,
      oneLiner: schema.angle.oneLiner,
      hookBn: schema.angle.hookBn,
    })
    .from(schema.angle)
    .where(
      and(eq(schema.angle.productId, productId), eq(schema.angle.workspaceId, ctx.workspaceId)),
    )
    .orderBy(asc(schema.angle.createdAt));
  return rows.map((r) => `${r.name} — ${r.oneLiner}${r.hookBn ? ` (hook: ${r.hookBn})` : ''}`);
}

export type AngleInput = Pick<
  Angle,
  | 'name'
  | 'oneLiner'
  | 'stage'
  | 'hookBn'
  | 'subHeadlineBn'
  | 'visualIdea'
  | 'proofElement'
  | 'ctaBadge'
  | 'whyItCouldWin'
>;

export async function insertAngles(
  ctx: Ctx,
  productId: string,
  source: Angle['source'],
  angles: AngleInput[],
  generationRunId: string | null,
) {
  if (!angles.length) return [];
  const db = await getDb();
  return db
    .insert(schema.angle)
    .values(
      angles.map((a) => ({
        ...a,
        workspaceId: ctx.workspaceId,
        productId,
        source,
        generationRunId,
        createdBy: ctx.userId,
      })),
    )
    .returning();
}

export async function updateAngle(ctx: Ctx, angleId: string, patch: Partial<AngleInput>) {
  await ownAngle(ctx, angleId);
  const db = await getDb();
  const [a] = await db
    .update(schema.angle)
    .set({ ...patch, updatedAt: new Date() })
    .where(eq(schema.angle.id, angleId))
    .returning();
  return a!;
}

export async function setAngleStatus(ctx: Ctx, angleId: string, status: AngleStatus) {
  const a = await ownAngle(ctx, angleId);
  const db = await getDb();
  const patch: Partial<Angle> = { status, updatedAt: new Date() };
  // A considered idea that gets used becomes a real angle.
  if (a.source === 'considered' && status !== 'archived' && status !== 'idea') {
    patch.source = 'manual';
  }
  if (status === 'in_graphic_test' && !a.testDate) patch.testDate = todayDhaka();
  await db.update(schema.angle).set(patch).where(eq(schema.angle.id, angleId));

  // One daily winner per product per test day: the others tested that day lost.
  if (status === 'daily_winner') {
    const day = a.testDate ?? todayDhaka();
    if (!a.testDate)
      await db.update(schema.angle).set({ testDate: day }).where(eq(schema.angle.id, angleId));
    await db
      .update(schema.angle)
      .set({ status: 'lost', updatedAt: new Date() })
      .where(
        and(
          eq(schema.angle.productId, a.productId),
          eq(schema.angle.testDate, day),
          ne(schema.angle.id, angleId),
          inArray(schema.angle.status, ['in_graphic_test', 'daily_winner']),
        ),
      );
  }
}

export async function setAngleResults(
  ctx: Ctx,
  angleId: string,
  r: {
    spendTk: number | null;
    purchases: number | null;
    ctr: number | null;
    testDate?: string | null;
  },
) {
  await ownAngle(ctx, angleId);
  const db = await getDb();
  await db
    .update(schema.angle)
    .set({
      spendTk: r.spendTk,
      purchases: r.purchases,
      ctr: r.ctr,
      ...(r.testDate !== undefined ? { testDate: r.testDate } : {}),
      updatedAt: new Date(),
    })
    .where(eq(schema.angle.id, angleId));
}
