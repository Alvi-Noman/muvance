import { and, asc, eq } from 'drizzle-orm';
import { cookies, headers } from 'next/headers';
import { redirect } from 'next/navigation';
import { getDb, schema } from '@/db';
import { getAuth } from './auth';
import type { WeekDay } from './dates';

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

export class AuthError extends Error {
  constructor(
    message: string,
    public status: number,
  ) {
    super(message);
  }
}

export async function getUser() {
  const h = await headers();
  const auth = await getAuth();
  const s = await auth.api.getSession({ headers: h });
  return s?.user ?? null;
}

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
  const m = rows.find((r) => r.workspaceId === wanted) ?? rows[0]!;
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

/** For pages: sends people to sign in or to create a workspace. */
export async function requireCtx(): Promise<Ctx> {
  const user = await getUser();
  if (!user) redirect('/sign-in');
  const ctx = await getCtx();
  if (!ctx) redirect('/onboarding');
  return ctx;
}

/** For server actions and API routes: throws instead of redirecting. */
export async function ctxOrThrow(): Promise<Ctx> {
  const ctx = await getCtx();
  if (!ctx) throw new AuthError('Please sign in again.', 401);
  return ctx;
}

export function assertOwner(ctx: Ctx) {
  if (ctx.role !== 'owner') throw new AuthError('Only the workspace owner can do this.', 403);
}

export async function membershipsOf(userId: string) {
  const db = await getDb();
  return db
    .select({ id: schema.workspace.id, name: schema.workspace.name, role: schema.membership.role })
    .from(schema.membership)
    .innerJoin(schema.workspace, eq(schema.workspace.id, schema.membership.workspaceId))
    .where(and(eq(schema.membership.userId, userId)));
}
