import { getDb, migrateDb } from "../src/db/client";

const db = await getDb();
await migrateDb(db);
console.log(`Migrated ${process.env.DATABASE_URL ? "Postgres (DATABASE_URL)" : "local PGlite (.data/pglite)"}`);
process.exit(0);
