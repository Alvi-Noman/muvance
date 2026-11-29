import { and, eq, gte, inArray, isNull } from 'drizzle-orm';
import { getDb, schema } from '@/db';
import { addDays, dayIndexInWeek, todayDhaka, weekStartOf } from '@/lib/dates';
import type { Ctx } from '@/lib/session';

const DHAKA_MS = 6 * 60 * 60 * 1000;
const dhakaDay = (d: Date) => new Date(d.getTime() + DHAKA_MS).toISOString().slice(0, 10);

export type TodayProduct = {
  productId: string;
  productName: string;
  clientId: string;
  clientName: string;
  businessType: 'problem_solving' | 'lifestyle';
  anglesToday: number;
  pickWinnerDay: string | null;
  pickWinnerCount: number;
  weekWinners: number;
  needsVideoTest: boolean;
  resultsDue: { videoTestId: string; days: number }[];
};

/** The daily checklist across every product. */
export async function todayChecklist(ctx: Ctx, now = new Date()) {
  const db = await getDb();
  const today = todayDhaka(now);
  const weekStart = weekStartOf(today, ctx.weekStartDay);
  const dayIdx = dayIndexInWeek(today, ctx.weekStartDay);
  // Daily graphics run on the first five days of the week (Sat–Wed); the video test is built from day 6 (Thu).
  const isGenerationDay = dayIdx <= 4;
  const isVideoTestDay = dayIdx >= 5;

  const products = await db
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
  if (!products.length) return { today, weekStart, isGenerationDay, isVideoTestDay, products: [] };
  const ids = products.map((p) => p.product.id);

  const since = addDays(today, -10);
  const angles = await db
    .select({
      productId: schema.angle.productId,
      source: schema.angle.source,
      status: schema.angle.status,
      testDate: schema.angle.testDate,
      createdAt: schema.angle.createdAt,
    })
    .from(schema.angle)
    .where(
      and(
        inArray(schema.angle.productId, ids),
        gte(schema.angle.createdAt, new Date(`${since}T00:00:00+06:00`)),
      ),
    );
  // Angles tested in the last 10 days may be older than that.
  const tested = await db
    .select({
      productId: schema.angle.productId,
      status: schema.angle.status,
      testDate: schema.angle.testDate,
    })
    .from(schema.angle)
    .where(and(inArray(schema.angle.productId, ids), gte(schema.angle.testDate, since)));

  const tests = await db
    .select()
    .from(schema.videoTest)
    .where(inArray(schema.videoTest.productId, ids));
  const runningIds = tests.filter((t) => t.status === 'running').map((t) => t.id);
  const winners = runningIds.length
    ? await db
        .select({ id: schema.videoTestItem.videoTestId })
        .from(schema.videoTestItem)
        .where(
          and(
            inArray(schema.videoTestItem.videoTestId, runningIds),
            eq(schema.videoTestItem.isWinner, true),
          ),
        )
    : [];

  const result: TodayProduct[] = products.map(({ product, client }) => {
    const mine = angles.filter((a) => a.productId === product.id);
    const anglesToday = mine.filter(
      (a) => a.source !== 'considered' && dhakaDay(new Date(a.createdAt)) === today,
    ).length;

    // The most recent earlier test day with 2+ angles and no winner picked.
    const myTested = tested.filter(
      (a) => a.productId === product.id && a.testDate && a.testDate < today,
    );
    const days = [...new Set(myTested.map((a) => a.testDate!))].sort().reverse();
    let pickWinnerDay: string | null = null;
    let pickWinnerCount = 0;
    const latest = days[0];
    if (latest && latest >= addDays(today, -4)) {
      const dayAngles = myTested.filter((a) => a.testDate === latest);
      const decided = dayAngles.some((a) =>
        ['daily_winner', 'in_video_test', 'winning_hook', 'video_lost'].includes(a.status),
      );
      if (dayAngles.length >= 2 && !decided) {
        pickWinnerDay = latest;
        pickWinnerCount = dayAngles.length;
      }
    }

    const weekWinners = tested.filter(
      (a) =>
        a.productId === product.id &&
        a.status === 'daily_winner' &&
        a.testDate! >= weekStart &&
        a.testDate! <= addDays(weekStart, 6),
    ).length;
    const hasTestThisWeek = tests.some(
      (t) => t.productId === product.id && t.weekStart === weekStart,
    );

    const resultsDue = tests
      .filter(
        (t) =>
          t.productId === product.id &&
          t.status === 'running' &&
          t.runningSince &&
          now.getTime() - new Date(t.runningSince).getTime() >= 3 * 24 * 60 * 60 * 1000 &&
          !winners.some((w) => w.id === t.id),
      )
      .map((t) => ({
        videoTestId: t.id,
        days: Math.floor((now.getTime() - new Date(t.runningSince!).getTime()) / 86_400_000),
      }));

    return {
      productId: product.id,
      productName: product.name,
      clientId: client.id,
      clientName: client.name,
      businessType: product.businessType,
      anglesToday,
      pickWinnerDay,
      pickWinnerCount,
      weekWinners,
      needsVideoTest: isVideoTestDay && weekWinners >= 3 && !hasTestThisWeek,
      resultsDue,
    };
  });

  return { today, weekStart, isGenerationDay, isVideoTestDay, products: result };
}
