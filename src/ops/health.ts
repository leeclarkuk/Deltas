import { and, desc, eq, isNotNull, isNull, sql } from "drizzle-orm";
import type { Db } from "@/db/client";
import { boards, candidates, postings, runs } from "@/db/schema";

/** Ingest runs hourly; three missed runs in a row means something is wrong. */
export const STALE_AFTER_MS = 3 * 60 * 60 * 1000;

export interface Health {
  ok: boolean;
  problems: string[];
  lastIngest: { finishedAt: string; ok: boolean } | null;
  lastDiscovery: { finishedAt: string; ok: boolean } | null;
  boards: Record<"active" | "failing" | "disabled", number>;
  openPostings: number;
  reviewQueue: { boards: number; postings: number };
}

export async function getHealth(db: Db, now = new Date()): Promise<Health> {
  const lastRun = async (kind: string) => {
    const [r] = await db
      .select({ finishedAt: runs.finishedAt, ok: runs.ok })
      .from(runs)
      .where(and(eq(runs.kind, kind), isNotNull(runs.finishedAt)))
      .orderBy(desc(runs.startedAt))
      .limit(1);
    return r ? { finishedAt: r.finishedAt!.toISOString(), ok: Boolean(r.ok) } : null;
  };
  const lastIngest = await lastRun("ingest");
  const lastDiscovery = await lastRun("discover");

  const boardCounts = { active: 0, failing: 0, disabled: 0 };
  for (const row of await db.select({ status: boards.status, n: sql<number>`count(*)::int` }).from(boards).groupBy(boards.status)) {
    boardCounts[row.status] = row.n;
  }
  const [open] = await db
    .select({ n: sql<number>`count(*)::int` })
    .from(postings)
    .where(and(isNull(postings.closedAt), sql`coalesce(${postings.reviewVerdict}::text, ${postings.matchVerdict}::text) = 'match'`));
  const [maybe] = await db
    .select({ n: sql<number>`count(*)::int` })
    .from(postings)
    .where(and(isNull(postings.closedAt), eq(postings.matchVerdict, "maybe"), isNull(postings.reviewVerdict)));
  const [reviewBoards] = await db.select({ n: sql<number>`count(*)::int` }).from(candidates).where(eq(candidates.outcome, "review"));

  const problems: string[] = [];
  if (!lastIngest) problems.push("no ingest has finished yet");
  else if (now.getTime() - Date.parse(lastIngest.finishedAt) > STALE_AFTER_MS) problems.push(`last ingest finished at ${lastIngest.finishedAt}`);
  else if (!lastIngest.ok) problems.push("last ingest failed");
  const total = boardCounts.active + boardCounts.failing;
  if (total && boardCounts.failing / total > 0.2) problems.push(`${boardCounts.failing} of ${total} boards failing`);

  return {
    ok: problems.length === 0,
    problems,
    lastIngest,
    lastDiscovery,
    boards: boardCounts,
    openPostings: open?.n ?? 0,
    reviewQueue: { boards: reviewBoards?.n ?? 0, postings: maybe?.n ?? 0 },
  };
}
