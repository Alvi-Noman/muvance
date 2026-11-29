import { randomBytes } from 'node:crypto';
import { and, asc, eq, gt, isNull, sql } from 'drizzle-orm';
import { getDb, schema } from '@/db';
import type { WeekDay } from '@/lib/dates';
import type { Ctx, Role } from '@/lib/session';
import { assertOwner } from '@/lib/session';

export async function createWorkspace(userId: string, name: string) {
  const db = await getDb();
  return db.transaction(async (tx) => {
    const [ws] = await tx.insert(schema.workspace).values({ name: name.trim() }).returning();
    await tx.insert(schema.membership).values({ workspaceId: ws!.id, userId, role: 'owner' });
    return ws!;
  });
}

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

export async function listInvites(ctx: Ctx) {
  const db = await getDb();
  return db
    .select()
    .from(schema.invite)
    .where(
      and(
        eq(schema.invite.workspaceId, ctx.workspaceId),
        isNull(schema.invite.acceptedAt),
        gt(schema.invite.expiresAt, new Date()),
      ),
    )
    .orderBy(asc(schema.invite.createdAt));
}

export async function createInvite(ctx: Ctx, email: string, role: Role) {
  assertOwner(ctx);
  const db = await getDb();
  const token = randomBytes(24).toString('base64url');
  const [inv] = await db
    .insert(schema.invite)
    .values({
      workspaceId: ctx.workspaceId,
      email: email.trim().toLowerCase(),
      role,
      token,
      expiresAt: new Date(Date.now() + 14 * 24 * 60 * 60 * 1000),
    })
    .returning();
  return inv!;
}

export async function revokeInvite(ctx: Ctx, inviteId: string) {
  assertOwner(ctx);
  const db = await getDb();
  await db
    .delete(schema.invite)
    .where(and(eq(schema.invite.id, inviteId), eq(schema.invite.workspaceId, ctx.workspaceId)));
}

export async function inviteByToken(token: string) {
  const db = await getDb();
  const [row] = await db
    .select({ invite: schema.invite, workspaceName: schema.workspace.name })
    .from(schema.invite)
    .innerJoin(schema.workspace, eq(schema.workspace.id, schema.invite.workspaceId))
    .where(eq(schema.invite.token, token));
  if (!row || row.invite.acceptedAt || row.invite.expiresAt < new Date()) return null;
  return row;
}

/** Joins the workspace. The invite works for the email it was sent to. */
export async function acceptInvite(user: { id: string; email: string }, token: string) {
  const row = await inviteByToken(token);
  if (!row) throw new Error('This invite has expired or was already used.');
  if (row.invite.email !== user.email.toLowerCase()) {
    throw new Error(
      `This invite is for ${row.invite.email}. Sign in with that email to accept it.`,
    );
  }
  const db = await getDb();
  await db.transaction(async (tx) => {
    await tx
      .insert(schema.membership)
      .values({ workspaceId: row.invite.workspaceId, userId: user.id, role: row.invite.role })
      .onConflictDoNothing();
    await tx
      .update(schema.invite)
      .set({ acceptedAt: new Date() })
      .where(eq(schema.invite.id, row.invite.id));
  });
  return row.invite.workspaceId;
}

export async function setMemberRole(ctx: Ctx, membershipId: string, role: Role) {
  assertOwner(ctx);
  const db = await getDb();
  await db.transaction(async (tx) => {
    await tx
      .update(schema.membership)
      .set({ role })
      .where(
        and(
          eq(schema.membership.id, membershipId),
          eq(schema.membership.workspaceId, ctx.workspaceId),
        ),
      );
    await ensureAnOwner(tx, ctx.workspaceId);
  });
}

export async function removeMember(ctx: Ctx, membershipId: string) {
  assertOwner(ctx);
  const db = await getDb();
  await db.transaction(async (tx) => {
    await tx
      .delete(schema.membership)
      .where(
        and(
          eq(schema.membership.id, membershipId),
          eq(schema.membership.workspaceId, ctx.workspaceId),
        ),
      );
    await ensureAnOwner(tx, ctx.workspaceId);
  });
}

async function ensureAnOwner(
  tx: Parameters<Parameters<Awaited<ReturnType<typeof getDb>>['transaction']>[0]>[0],
  workspaceId: string,
) {
  const [r] = await tx
    .select({ n: sql<number>`count(*)::int` })
    .from(schema.membership)
    .where(
      and(eq(schema.membership.workspaceId, workspaceId), eq(schema.membership.role, 'owner')),
    );
  if (!r || r.n < 1) throw new Error('A workspace needs at least one owner.');
}

/** Pending invites for this email (shown after sign-up). */
export async function invitesForEmail(email: string) {
  const db = await getDb();
  return db
    .select({ token: schema.invite.token, workspaceName: schema.workspace.name })
    .from(schema.invite)
    .innerJoin(schema.workspace, eq(schema.workspace.id, schema.invite.workspaceId))
    .where(
      and(
        eq(schema.invite.email, email.toLowerCase()),
        isNull(schema.invite.acceptedAt),
        gt(schema.invite.expiresAt, new Date()),
      ),
    );
}
