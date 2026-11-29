// npm run seed -w @muvance/scripts -- you@example.com
// Creates a "Muvance Demo" workspace owned by that (already signed-up) user, with demo data.
import { eq } from 'drizzle-orm';
import { getDb, schema } from './index';
import { seedDemo } from './seed';

const email = process.argv[2]?.toLowerCase();
const db = await getDb();
let userId: string | null = null;
if (email) {
  const [u] = await db.select().from(schema.user).where(eq(schema.user.email, email));
  if (!u) {
    console.error(`No user with email ${email}. Sign up in the app first.`);
    process.exit(1);
  }
  userId = u.id;
}
const [ws] = await db.insert(schema.workspace).values({ name: 'Muvance Demo' }).returning();
if (userId)
  await db.insert(schema.membership).values({ workspaceId: ws!.id, userId, role: 'owner' });
const out = await seedDemo(ws!.id, userId);
console.log('Seeded demo workspace', ws!.id, out);
process.exit(0);
