import { mkdirSync } from "node:fs";
import type { PgDatabase, PgQueryResultHKT } from "drizzle-orm/pg-core";
import * as schema from "./schema";

export type Db = PgDatabase<PgQueryResultHKT, typeof schema>;

export const MIGRATIONS_FOLDER = "./drizzle";
const LOCAL_DATA_DIR = ".data/pglite";

let cached: Promise<Db> | undefined;

/**
 * DATABASE_URL set: Postgres (Neon in production) via postgres.js.
 * Unset: an embedded PGlite database on disk, so local dev needs no server.
 */
export function getDb(): Promise<Db> {
  cached ??= connect();
  return cached;
}

async function connect(): Promise<Db> {
  const url = process.env.DATABASE_URL;
  if (url) {
    const { default: postgres } = await import("postgres");
    const { drizzle } = await import("drizzle-orm/postgres-js");
    // prepare: false keeps it compatible with Neon's pooled (PgBouncer) endpoint.
    return drizzle(postgres(url, { prepare: false, max: 5 }), { schema });
  }
  mkdirSync(LOCAL_DATA_DIR, { recursive: true });
  return createPgliteDb(LOCAL_DATA_DIR);
}

/** PGlite database; omit dataDir for an in-memory one (tests). */
export async function createPgliteDb(dataDir?: string): Promise<Db> {
  const { PGlite } = await import("@electric-sql/pglite");
  const { drizzle } = await import("drizzle-orm/pglite");
  return drizzle(new PGlite(dataDir), { schema });
}

export async function migrateDb(db: Db): Promise<void> {
  if (process.env.DATABASE_URL) {
    const { migrate } = await import("drizzle-orm/postgres-js/migrator");
    await migrate(db as Parameters<typeof migrate>[0], { migrationsFolder: MIGRATIONS_FOLDER });
  } else {
    const { migrate } = await import("drizzle-orm/pglite/migrator");
    await migrate(db as Parameters<typeof migrate>[0], { migrationsFolder: MIGRATIONS_FOLDER });
  }
}
