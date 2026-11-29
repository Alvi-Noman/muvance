import { and, asc, desc, eq, inArray, max } from 'drizzle-orm';
import { getDb, schema } from '@/db';
import type { FullScript, Intro, ScriptRow, VariationRow } from '@/db/schema';
import { ddmm, todayDhaka } from '@/lib/dates';
import type { Ctx } from '@/lib/session';
import {
  NotFoundError,
  ownBase,
  ownProduct,
  ownVariation,
  ownVideoTest,
  ownWinningScript,
} from './core';

export type Base = typeof schema.base.$inferSelect;
export type VideoTest = typeof schema.videoTest.$inferSelect;
export type VideoTestItem = typeof schema.videoTestItem.$inferSelect;
export type WinningScript = typeof schema.winningScript.$inferSelect;
export type ScriptVariation = typeof schema.scriptVariation.$inferSelect;

// ---------- Bases ----------

export async function listBases(ctx: Ctx, productId: string) {
  await ownProduct(ctx, productId);
  const db = await getDb();
  return db
    .select()
    .from(schema.base)
    .where(and(eq(schema.base.productId, productId), eq(schema.base.workspaceId, ctx.workspaceId)))
    .orderBy(desc(schema.base.version));
}

export async function createBase(
  ctx: Ctx,
  productId: string,
  data: { baseRows: ScriptRow[]; outroRows: ScriptRow[]; estDurationSec: number },
  generationRunId: string | null,
) {
  await ownProduct(ctx, productId);
  const db = await getDb();
  return db.transaction(async (tx) => {
    const [m] = await tx
      .select({ v: max(schema.base.version) })
      .from(schema.base)
      .where(eq(schema.base.productId, productId));
    const version = (m?.v ?? 0) + 1;
    const [existingActive] = await tx
      .select({ id: schema.base.id })
      .from(schema.base)
      .where(and(eq(schema.base.productId, productId), eq(schema.base.isActive, true)));
    const [b] = await tx
      .insert(schema.base)
      .values({
        workspaceId: ctx.workspaceId,
        productId,
        version,
        // The first base becomes active; alternatives wait until someone picks them.
        isActive: !existingActive,
        baseRows: data.baseRows,
        outroRows: data.outroRows,
        estDurationSec: Math.round(data.estDurationSec),
        generationRunId,
        createdBy: ctx.userId,
      })
      .returning();
    return b!;
  });
}

export async function updateBaseRows(
  ctx: Ctx,
  baseId: string,
  data: { baseRows: ScriptRow[]; outroRows: ScriptRow[]; estDurationSec?: number },
) {
  await ownBase(ctx, baseId);
  const db = await getDb();
  await db
    .update(schema.base)
    .set({
      baseRows: data.baseRows,
      outroRows: data.outroRows,
      ...(data.estDurationSec !== undefined
        ? { estDurationSec: Math.round(data.estDurationSec) }
        : {}),
    })
    .where(eq(schema.base.id, baseId));
}

export async function setActiveBase(ctx: Ctx, baseId: string) {
  const b = await ownBase(ctx, baseId);
  const db = await getDb();
  await db.transaction(async (tx) => {
    await tx
      .update(schema.base)
      .set({ isActive: false })
      .where(eq(schema.base.productId, b.productId));
    await tx.update(schema.base).set({ isActive: true }).where(eq(schema.base.id, baseId));
  });
}

// ---------- Video tests ----------

export async function listVideoTests(ctx: Ctx, productId: string) {
  await ownProduct(ctx, productId);
  const db = await getDb();
  const tests = await db
    .select()
    .from(schema.videoTest)
    .where(
      and(
        eq(schema.videoTest.productId, productId),
        eq(schema.videoTest.workspaceId, ctx.workspaceId),
      ),
    )
    .orderBy(desc(schema.videoTest.createdAt));
  if (!tests.length) return [];
  const items = await db
    .select({ item: schema.videoTestItem, angle: schema.angle })
    .from(schema.videoTestItem)
    .innerJoin(schema.angle, eq(schema.angle.id, schema.videoTestItem.angleId))
    .where(
      inArray(
        schema.videoTestItem.videoTestId,
        tests.map((t) => t.id),
      ),
    )
    .orderBy(asc(schema.videoTestItem.hookIndex));
  const bases = await db
    .select()
    .from(schema.base)
    .where(inArray(schema.base.id, [...new Set(tests.map((t) => t.baseId))]));
  return tests.map((t) => ({
    ...t,
    base: bases.find((b) => b.id === t.baseId)!,
    items: items.filter((i) => i.item.videoTestId === t.id),
  }));
}

export function adNameFor(clientName: string, productName: string, hookIndex: number, day: string) {
  const clean = (s: string) =>
    s
      .normalize('NFKD')
      .replace(/[^\w\s-]/g, '')
      .trim()
      .replace(/[\s-]+/g, '')
      .toUpperCase()
      .slice(0, 16) || 'X';
  return `${clean(clientName)}_${clean(productName)}_H${hookIndex}_${ddmm(day)}`;
}

export async function createVideoTest(
  ctx: Ctx,
  productId: string,
  input: { weekStart: string; baseId: string; angleIds: string[] },
) {
  const { product, client } = await ownProduct(ctx, productId);
  const b = await ownBase(ctx, input.baseId);
  if (b.productId !== productId) throw new NotFoundError('Base not found');
  if (input.angleIds.length < 1 || input.angleIds.length > 8) {
    throw new Error('Pick between 1 and 8 hooks (5–6 is best).');
  }
  const db = await getDb();
  const angles = await db
    .select()
    .from(schema.angle)
    .where(and(inArray(schema.angle.id, input.angleIds), eq(schema.angle.productId, productId)));
  if (angles.length !== input.angleIds.length) throw new NotFoundError('Angle not found');
  const day = todayDhaka();
  return db.transaction(async (tx) => {
    const [t] = await tx
      .insert(schema.videoTest)
      .values({
        workspaceId: ctx.workspaceId,
        productId,
        weekStart: input.weekStart,
        baseId: input.baseId,
        createdBy: ctx.userId,
      })
      .returning();
    await tx.insert(schema.videoTestItem).values(
      input.angleIds.map((angleId, i) => ({
        videoTestId: t!.id,
        angleId,
        hookIndex: i + 1,
        adName: adNameFor(client.name, product.name, i + 1, day),
      })),
    );
    await tx
      .update(schema.angle)
      .set({ status: 'in_video_test', updatedAt: new Date() })
      .where(inArray(schema.angle.id, input.angleIds));
    return t!;
  });
}

export async function testItems(ctx: Ctx, videoTestId: string) {
  await ownVideoTest(ctx, videoTestId);
  const db = await getDb();
  return db
    .select({ item: schema.videoTestItem, angle: schema.angle })
    .from(schema.videoTestItem)
    .innerJoin(schema.angle, eq(schema.angle.id, schema.videoTestItem.angleId))
    .where(eq(schema.videoTestItem.videoTestId, videoTestId))
    .orderBy(asc(schema.videoTestItem.hookIndex));
}

async function ownItem(ctx: Ctx, itemId: string) {
  const db = await getDb();
  const [row] = await db
    .select({ item: schema.videoTestItem, test: schema.videoTest })
    .from(schema.videoTestItem)
    .innerJoin(schema.videoTest, eq(schema.videoTest.id, schema.videoTestItem.videoTestId))
    .where(
      and(eq(schema.videoTestItem.id, itemId), eq(schema.videoTest.workspaceId, ctx.workspaceId)),
    );
  if (!row) throw new NotFoundError('Video not found');
  return row;
}

export async function setIntro(ctx: Ctx, itemId: string, intro: Intro) {
  await ownItem(ctx, itemId);
  const db = await getDb();
  await db.update(schema.videoTestItem).set({ intro }).where(eq(schema.videoTestItem.id, itemId));
}

export async function setItemResults(
  ctx: Ctx,
  itemId: string,
  r: { spendTk: number | null; hookRatePct: number | null; purchases: number | null },
) {
  await ownItem(ctx, itemId);
  const db = await getDb();
  await db.update(schema.videoTestItem).set(r).where(eq(schema.videoTestItem.id, itemId));
}

export async function setVideoTestStatus(ctx: Ctx, id: string, status: 'draft' | 'running') {
  await ownVideoTest(ctx, id);
  const db = await getDb();
  await db
    .update(schema.videoTest)
    .set({ status, runningSince: status === 'running' ? new Date() : null })
    .where(eq(schema.videoTest.id, id));
}

/** The winning hook: angle → winning_hook, the rest → video_lost, and save the full script. */
export async function markWinningHook(ctx: Ctx, itemId: string) {
  const { item, test } = await ownItem(ctx, itemId);
  if (!item.intro) throw new Error('This video has no intro yet.');
  const db = await getDb();
  const b = await ownBase(ctx, test.baseId);
  const a = await db.select().from(schema.angle).where(eq(schema.angle.id, item.angleId));
  const angle = a[0]!;
  return db.transaction(async (tx) => {
    const items = await tx
      .select()
      .from(schema.videoTestItem)
      .where(eq(schema.videoTestItem.videoTestId, test.id));
    await tx
      .update(schema.videoTestItem)
      .set({ isWinner: false })
      .where(eq(schema.videoTestItem.videoTestId, test.id));
    await tx
      .update(schema.videoTestItem)
      .set({ isWinner: true })
      .where(eq(schema.videoTestItem.id, itemId));
    const others = items.filter((i) => i.id !== itemId).map((i) => i.angleId);
    if (others.length) {
      await tx
        .update(schema.angle)
        .set({ status: 'video_lost', updatedAt: new Date() })
        .where(inArray(schema.angle.id, others));
    }
    await tx
      .update(schema.angle)
      .set({ status: 'winning_hook', updatedAt: new Date() })
      .where(eq(schema.angle.id, item.angleId));
    await tx
      .update(schema.videoTest)
      .set({ status: 'done' })
      .where(eq(schema.videoTest.id, test.id));
    // Only one winning script per test: replace an earlier pick.
    await tx.delete(schema.winningScript).where(
      inArray(
        schema.winningScript.videoTestItemId,
        items.map((i) => i.id),
      ),
    );
    const intro = item.intro!;
    const fullScript: FullScript = {
      intro: [
        {
          part: 'Intro (hook)',
          spokenLineBn: intro.spokenIntroBn,
          onScreenText: intro.onScreenText,
          broll: intro.first3SecVisual,
        },
      ],
      base: b.baseRows,
      outro: b.outroRows,
      angleName: angle.name,
      hookBn: angle.hookBn,
    };
    const [ws] = await tx
      .insert(schema.winningScript)
      .values({
        workspaceId: ctx.workspaceId,
        productId: test.productId,
        videoTestItemId: itemId,
        title: `${angle.name} (H${item.hookIndex}, base v${b.version})`,
        fullScript,
        source: 'video_test',
      })
      .returning();
    return ws!;
  });
}

// ---------- Winning scripts & variations ----------

export async function listWinningScripts(ctx: Ctx, productId: string) {
  await ownProduct(ctx, productId);
  const db = await getDb();
  return db
    .select()
    .from(schema.winningScript)
    .where(
      and(
        eq(schema.winningScript.productId, productId),
        eq(schema.winningScript.workspaceId, ctx.workspaceId),
      ),
    )
    .orderBy(desc(schema.winningScript.createdAt));
}

export async function createPastedScript(ctx: Ctx, productId: string, title: string, text: string) {
  await ownProduct(ctx, productId);
  const db = await getDb();
  const [ws] = await db
    .insert(schema.winningScript)
    .values({
      workspaceId: ctx.workspaceId,
      productId,
      title: title.trim() || 'Pasted script',
      fullScript: { intro: [], base: [], outro: [], pasted: text },
      source: 'manual',
    })
    .returning();
  return ws!;
}

export async function listVariations(ctx: Ctx, winningScriptId: string) {
  await ownWinningScript(ctx, winningScriptId);
  const db = await getDb();
  return db
    .select()
    .from(schema.scriptVariation)
    .where(
      and(
        eq(schema.scriptVariation.winningScriptId, winningScriptId),
        eq(schema.scriptVariation.workspaceId, ctx.workspaceId),
      ),
    )
    .orderBy(asc(schema.scriptVariation.formatId), desc(schema.scriptVariation.version));
}

export async function saveVariation(
  ctx: Ctx,
  input: {
    winningScriptId: string;
    formatId: number;
    extraInputs: Record<string, string>;
    constraints: string;
    castLocationProps: string;
    rows: VariationRow[];
    estDurationSec: number;
    generationRunId: string | null;
  },
) {
  const ws = await ownWinningScript(ctx, input.winningScriptId);
  const db = await getDb();
  const [m] = await db
    .select({ v: max(schema.scriptVariation.version) })
    .from(schema.scriptVariation)
    .where(
      and(
        eq(schema.scriptVariation.winningScriptId, ws.id),
        eq(schema.scriptVariation.formatId, input.formatId),
      ),
    );
  const [v] = await db
    .insert(schema.scriptVariation)
    .values({
      workspaceId: ctx.workspaceId,
      productId: ws.productId,
      winningScriptId: ws.id,
      formatId: input.formatId,
      extraInputs: input.extraInputs,
      constraints: input.constraints,
      castLocationProps: input.castLocationProps,
      rows: input.rows,
      estDurationSec: Math.round(input.estDurationSec),
      version: (m?.v ?? 0) + 1,
      generationRunId: input.generationRunId,
      createdBy: ctx.userId,
    })
    .returning();
  return v!;
}

/** Edits save as a new version, so earlier versions stay. */
export async function editVariation(
  ctx: Ctx,
  id: string,
  data: { castLocationProps: string; rows: VariationRow[] },
) {
  const v = await ownVariation(ctx, id);
  return saveVariation(ctx, {
    winningScriptId: v.winningScriptId,
    formatId: v.formatId,
    extraInputs: v.extraInputs,
    constraints: v.constraints,
    castLocationProps: data.castLocationProps,
    rows: data.rows,
    estDurationSec: v.estDurationSec,
    generationRunId: v.generationRunId,
  });
}

export async function deleteVariation(ctx: Ctx, id: string) {
  await ownVariation(ctx, id);
  const db = await getDb();
  await db.delete(schema.scriptVariation).where(eq(schema.scriptVariation.id, id));
}

/** The script as text for prompts and copying. */
export function scriptText(s: FullScript): string {
  if (s.pasted) return s.pasted;
  const part = (title: string, rows: ScriptRow[]) =>
    rows.length
      ? `${title}:\n${rows.map((r) => `- ${r.spokenLineBn}${r.onScreenText ? ` [on screen: ${r.onScreenText}]` : ''}`).join('\n')}`
      : '';
  return [part('INTRO (HOOK)', s.intro), part('BASE', s.base), part('OUTRO / CTA', s.outro)]
    .filter(Boolean)
    .join('\n\n');
}
