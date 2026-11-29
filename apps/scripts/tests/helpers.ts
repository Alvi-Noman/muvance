import { getDb, schema } from '@/db';
import type { Ctx } from '@/lib/session';

process.env.DATABASE_URL ??= 'pglite://memory';

let n = 0;
export async function makeUserWorkspace(name: string): Promise<Ctx> {
  const db = await getDb();
  n++;
  const userId = `user-${name}-${n}`;
  await db
    .insert(schema.user)
    .values({ id: userId, name, email: `${name.toLowerCase()}${n}@example.com` });
  const [ws] = await db
    .insert(schema.workspace)
    .values({ name: `${name} workspace` })
    .returning();
  await db.insert(schema.membership).values({ workspaceId: ws!.id, userId, role: 'owner' });
  return {
    userId,
    userName: name,
    email: `${name.toLowerCase()}${n}@example.com`,
    workspaceId: ws!.id,
    workspaceName: ws!.name,
    weekStartDay: 'SAT',
    role: 'owner',
  };
}
