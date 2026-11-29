import fs from 'node:fs';
import path from 'node:path';
import { drizzle as drizzlePg, type NodePgDatabase } from 'drizzle-orm/node-postgres';
import { Pool } from 'pg';
import * as schema from './schema';

export type DB = NodePgDatabase<typeof schema>;

type Holder = { db?: DB; ready?: Promise<void> };
// One connection pool per process (dev hot reloads included).
const holder = globalThis as unknown as { __scriptsDb?: Holder };
const state: Holder = (holder.__scriptsDb ??= {});

export const MIGRATIONS_DIR = path.join(process.cwd(), 'drizzle');

async function open(url: string): Promise<DB> {
  if (url.startsWith('pglite://')) {
    // Local development and tests without a Postgres server.
    const { PGlite } = await import('@electric-sql/pglite');
    const { drizzle } = await import('drizzle-orm/pglite');
    const dir = url.slice('pglite://'.length);
    if (dir !== 'memory') fs.mkdirSync(path.resolve(dir), { recursive: true });
    const pg = dir === 'memory' ? new PGlite() : new PGlite(path.resolve(dir));
    return drizzle(pg, { schema }) as unknown as DB;
  }
  const pool = new Pool({ connectionString: url, max: 10 });
  return drizzlePg(pool, { schema });
}

async function migrate(db: DB, url: string) {
  if (url.startsWith('pglite://')) {
    const { migrate: m } = await import('drizzle-orm/pglite/migrator');
    await m(db as never, { migrationsFolder: MIGRATIONS_DIR });
  } else {
    const { migrate: m } = await import('drizzle-orm/node-postgres/migrator');
    await m(db, { migrationsFolder: MIGRATIONS_DIR });
  }
}

/** The database, with migrations applied (once per process). */
export async function getDb(): Promise<DB> {
  if (!state.ready) {
    const url = process.env.DATABASE_URL;
    if (!url) throw new Error('DATABASE_URL is not set');
    state.ready = (async () => {
      const db = await open(url);
      await migrate(db, url);
      state.db = db;
    })();
    state.ready.catch(() => {
      state.ready = undefined;
    });
  }
  await state.ready;
  return state.db!;
}

/** For tests: use this database instead. */
export function setDbForTests(db: DB) {
  state.db = db;
  state.ready = Promise.resolve();
}

export { schema };
