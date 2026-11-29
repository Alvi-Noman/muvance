import { asc, eq, sql } from 'drizzle-orm';
import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import { cache } from 'react';
import { getDb, schema } from '@/db';
import type { WeekDay } from './dates';
import { ACCOUNT_COOKIE, fetchMuvanceMe, signInUrl, type MuvanceMe } from './muvance-account';

export type Role = 'owner' | 'strategist';
export type Ctx = {
  userId: string;
  userName: string;
  email: string;
  workspaceId: string;
  workspaceName: string;
  weekStartDay: WeekDay;
  role: Role;
};

export const WORKSPACE_COOKIE = 'scripts_ws';
/** Everyone with a Muvance account works in this one workspace. */
export const MUVANCE_WORKSPACE_ID = 'muvance';

export class AuthError extends Error {
  constructor(
    message: string,
    public status: number,
  ) {
    super(message);
  }
}

const userIdOf = (me: MuvanceMe) => `mv_${me.id}`;
const roleOf = (me: MuvanceMe): Role =>
  me.role === 'owner' || me.role === 'admin' ? 'owner' : 'strategist';

/** Keeps this app's copy of the Muvance account (and its place in the Muvance workspace) current. */
async function syncAccount(me: MuvanceMe) {
  const db = await getDb();
  const id = userIdOf(me);
  const email = (me.email ?? `${me.username ?? me.id}@accounts.muvance`).toLowerCase();
  await db
    .insert(schema.user)
    .values({ id, name: me.name, email, emailVerified: true, image: me.avatarUrl })
    .onConflictDoUpdate({
      target: schema.user.id,
      set: { name: me.name, email, image: me.avatarUrl, updatedAt: new Date() },
    });
  await db
    .insert(schema.workspace)
    .values({ id: MUVANCE_WORKSPACE_ID, name: 'Muvance' })
    .onConflictDoNothing();
  // Muvance owners and admins manage the workspace; everyone else is a strategist.
  await db
    .insert(schema.membership)
    .values({ workspaceId: MUVANCE_WORKSPACE_ID, userId: id, role: roleOf(me) })
    .onConflictDoUpdate({
      target: [schema.membership.workspaceId, schema.membership.userId],
      set: { role: sql`excluded.role` },
    });
  return { id, name: me.name, email };
}

/** The signed-in Muvance account, or null. Once per request. */
export const getUser = cache(async () => {
  const token = (await cookies()).get(ACCOUNT_COOKIE)?.value;
  const me = await fetchMuvanceMe(token);
  if (!me) return null;
  return syncAccount(me);
});

/** The signed-in user and their current workspace, or null. */
export async function getCtx(): Promise<Ctx | null> {
  const user = await getUser();
  if (!user) return null;
  const db = await getDb();
  const rows = await db
    .select({
      workspaceId: schema.workspace.id,
      workspaceName: schema.workspace.name,
      weekStartDay: schema.workspace.weekStartDay,
      role: schema.membership.role,
    })
    .from(schema.membership)
    .innerJoin(schema.workspace, eq(schema.workspace.id, schema.membership.workspaceId))
    .where(eq(schema.membership.userId, user.id))
    .orderBy(asc(schema.membership.createdAt));
  if (!rows.length) return null;
  const wanted = (await cookies()).get(WORKSPACE_COOKIE)?.value;
  const m =
    rows.find((r) => r.workspaceId === wanted) ??
    rows.find((r) => r.workspaceId === MUVANCE_WORKSPACE_ID) ??
    rows[0]!;
  return {
    userId: user.id,
    userName: user.name,
    email: user.email,
    workspaceId: m.workspaceId,
    workspaceName: m.workspaceName,
    weekStartDay: m.weekStartDay,
    role: m.role,
  };
}

/** For pages: sends people to the Muvance sign-in. */
export async function requireCtx(): Promise<Ctx> {
  const ctx = await getCtx();
  if (!ctx) redirect(signInUrl());
  return ctx;
}

/** For server actions and API routes: throws instead of redirecting. */
export async function ctxOrThrow(): Promise<Ctx> {
  const ctx = await getCtx();
  if (!ctx) throw new AuthError('Please sign in again.', 401);
  return ctx;
}

export function assertOwner(ctx: Ctx) {
  if (ctx.role !== 'owner') throw new AuthError('Only owners and admins can do this.', 403);
}
