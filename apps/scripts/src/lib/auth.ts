import { betterAuth } from 'better-auth';
import { drizzleAdapter } from 'better-auth/adapters/drizzle';
import { nextCookies } from 'better-auth/next-js';
import { getDb, schema } from '@/db';

function build(db: Awaited<ReturnType<typeof getDb>>) {
  const appUrl = process.env.APP_URL ?? 'http://localhost:3100';
  return betterAuth({
    appName: 'Muvance Script Studio',
    baseURL: appUrl,
    secret: process.env.AUTH_SECRET,
    trustedOrigins: [appUrl],
    database: drizzleAdapter(db, {
      provider: 'pg',
      schema: {
        user: schema.user,
        session: schema.session,
        account: schema.account,
        verification: schema.verification,
      },
    }),
    emailAndPassword: { enabled: true, minPasswordLength: 8, autoSignIn: true },
    session: { expiresIn: 60 * 60 * 24 * 30, updateAge: 60 * 60 * 24 },
    plugins: [nextCookies()],
  });
}

type Auth = ReturnType<typeof build>;
const holder = globalThis as unknown as { __scriptsAuth?: Promise<Auth> };

export function getAuth(): Promise<Auth> {
  holder.__scriptsAuth ??= getDb().then(build);
  return holder.__scriptsAuth;
}
