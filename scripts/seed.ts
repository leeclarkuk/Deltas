// Load data/seed-companies.json into companies and boards. Safe to re-run.
import { readFileSync } from "node:fs";
import { eq, sql } from "drizzle-orm";
import { z } from "zod";
import { getDb } from "../src/db/client";
import { atsEnum, boards, companies } from "../src/db/schema";

const Seed = z.array(
  z.object({ name: z.string().min(1), website: z.string().optional(), ats: z.enum(atsEnum.enumValues), slug: z.string().min(1) }),
);
const seed = Seed.parse(JSON.parse(readFileSync("data/seed-companies.json", "utf8")));

const db = await getDb();
let added = 0;
for (const s of seed) {
  const [existing] = await db
    .select({ id: companies.id })
    .from(companies)
    .where(eq(sql`lower(${companies.name})`, s.name.toLowerCase()));
  const company =
    existing ??
    (await db.insert(companies).values({ name: s.name, website: s.website ?? null }).returning({ id: companies.id }))[0]!;
  const rows = await db
    .insert(boards)
    .values({ companyId: company.id, ats: s.ats, slug: s.slug })
    .onConflictDoNothing()
    .returning({ id: boards.id });
  added += rows.length;
}
console.log(`Seeded ${seed.length} boards (${added} new)`);
process.exit(0);
