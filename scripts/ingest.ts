// Run the ingest locally: npm run ingest [-- ats:slug ...]
import { and, eq, sql } from "drizzle-orm";
import { adapters } from "../src/ats";
import { getDb } from "../src/db/client";
import { boards } from "../src/db/schema";
import { ingestBoards } from "../src/ingest/ingest";
import { recordRun } from "../src/ops/runs";

const db = await getDb();
const filters = process.argv.slice(2);
let boardIds: number[] | undefined;
if (filters.length) {
  boardIds = [];
  for (const f of filters) {
    const [ats, slug] = f.split(":");
    const rows = await db
      .select({ id: boards.id })
      .from(boards)
      .where(and(sql`${boards.ats}::text = ${ats}`, eq(sql`lower(${boards.slug})`, (slug ?? "").toLowerCase())));
    if (!rows.length) console.warn(`No board ${f}`);
    boardIds.push(...rows.map((r) => r.id));
  }
}

const summary = await recordRun(
  db,
  "ingest",
  () => ingestBoards({ db, adapters, boardIds, timeBudgetMs: 30 * 60_000 }),
  ({ results, ...counts }) => counts,
);
for (const r of summary.results.sort((a, b) => b.kept - a.kept)) {
  const status = r.ok ? `kept ${r.kept}/${r.fetched} (+${r.opened} -${r.closed})` : `FAILED ${r.error}`;
  console.log(`${r.ats.padEnd(10)} ${r.slug.padEnd(28)} ${status}`);
}
console.log(
  `\n${summary.boards} boards, ${summary.ok} ok, ${summary.failed} failed; ` +
    `${summary.opened} opened, ${summary.closed} closed`,
);
process.exit(0);
