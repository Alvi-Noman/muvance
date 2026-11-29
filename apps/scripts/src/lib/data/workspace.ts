import { asc, eq } from 'drizzle-orm';
import { getDb, schema } from '@/db';
import type { WeekDay } from '@/lib/dates';
import type { Ctx } from '@/lib/session';
import { assertOwner } from '@/lib/session';

// People come from Muvance accounts (added on the Admin CRM's People page): there are no
// separate invites here. Muvance owners and admins are owners of the workspace.

export async function updateWorkspace(ctx: Ctx, patch: { name?: string; weekStartDay?: WeekDay }) {
  assertOwner(ctx);
  const db = await getDb();
  await db
    .update(schema.workspace)
    .set({
      ...(patch.name?.trim() ? { name: patch.name.trim() } : {}),
      ...(patch.weekStartDay ? { weekStartDay: patch.weekStartDay } : {}),
    })
    .where(eq(schema.workspace.id, ctx.workspaceId));
}

export async function listMembers(ctx: Ctx) {
  const db = await getDb();
  return db
    .select({
      id: schema.membership.id,
      userId: schema.user.id,
      name: schema.user.name,
      email: schema.user.email,
      role: schema.membership.role,
      createdAt: schema.membership.createdAt,
    })
    .from(schema.membership)
    .innerJoin(schema.user, eq(schema.user.id, schema.membership.userId))
    .where(eq(schema.membership.workspaceId, ctx.workspaceId))
    .orderBy(asc(schema.membership.createdAt));
}
