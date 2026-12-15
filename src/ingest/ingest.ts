import { and, asc, eq, inArray, isNull, ne, notInArray, sql } from "drizzle-orm";
import type { AdapterRegistry, NormalizedPosting } from "@/ats/types";
import type { Db } from "@/db/client";
import { boards, postings, type Board } from "@/db/schema";
import { classify } from "@/match/classify";

/** A posting missing from this many successful fetches in a row is closed. */
export const CLOSE_AFTER_MISSED_RUNS = 2;
/** A board failing this many fetches in a row is marked failing. */
export const FAILING_AFTER = 3;

export interface IngestOptions {
  db: Db;
  adapters: AdapterRegistry;
  now?: () => Date;
  /** Stop starting new boards after this long. In-flight boards still finish. */
  timeBudgetMs?: number;
  concurrency?: number;
  /** Only these board ids (default: every board that is not disabled). */
  boardIds?: number[];
}

export interface BoardResult {
  boardId: number;
  ats: string;
  slug: string;
  ok: boolean;
  error?: string;
  fetched: number;
  kept: number;
  opened: number;
  closed: number;
  /** This run's failure is the one that marked the board failing. */
  becameFailing?: boolean;
}

export interface IngestSummary {
  boards: number;
  ok: number;
  failed: number;
  skippedForTime: number;
  opened: number;
  closed: number;
  results: BoardResult[];
}

export async function ingestBoards(opts: IngestOptions): Promise<IngestSummary> {
  const { db, adapters, now = () => new Date(), timeBudgetMs = 240_000, concurrency = 8 } = opts;
  const deadline = Date.now() + timeBudgetMs;

  // Oldest first, so a run cut short by the time budget picks up where the last one stopped.
  const queue = await db
    .select()
    .from(boards)
    .where(
      opts.boardIds
        ? and(ne(boards.status, "disabled"), inArray(boards.id, opts.boardIds))
        : ne(boards.status, "disabled"),
    )
    .orderBy(sql`${boards.lastIngestedAt} asc nulls first`, asc(boards.id));

  const results: BoardResult[] = [];
  let next = 0;
  const worker = async () => {
    while (next < queue.length && Date.now() < deadline) {
      const board = queue[next++]!;
      results.push(await ingestBoard(db, board, adapters, now()));
    }
  };
  await Promise.all(Array.from({ length: Math.min(concurrency, queue.length) }, worker));

  return {
    boards: results.length,
    ok: results.filter((r) => r.ok).length,
    failed: results.filter((r) => !r.ok).length,
    skippedForTime: queue.length - results.length,
    opened: results.reduce((n, r) => n + r.opened, 0),
    closed: results.reduce((n, r) => n + r.closed, 0),
    results,
  };
}

export async function ingestBoard(
  db: Db,
  board: Board,
  adapters: AdapterRegistry,
  now: Date,
): Promise<BoardResult> {
  const base = { boardId: board.id, ats: board.ats, slug: board.slug };

  let fetched: NormalizedPosting[];
  try {
    fetched = await adapters[board.ats](board.slug);
  } catch (err) {
    const error = err instanceof Error ? err.message : String(err);
    const failures = board.consecutiveFailures + 1;
    await db
      .update(boards)
      .set({
        consecutiveFailures: failures,
        lastError: error.slice(0, 500),
        lastIngestedAt: now,
        status: failures >= FAILING_AFTER ? "failing" : board.status,
      })
      .where(eq(boards.id, board.id));
    const becameFailing = failures >= FAILING_AFTER && board.status === "active";
    return { ...base, ok: false, error, fetched: 0, kept: 0, opened: 0, closed: 0, becameFailing };
  }

  // Some boards list the same posting twice; the upsert needs unique ids.
  const kept = [...new Map(fetched.map((p) => [p.externalId, p])).values()].flatMap((p) => {
    const c = classify(p);
    return c.verdict === "reject" ? [] : [{ p, c: { ...c, verdict: c.verdict } }];
  });

  const { opened, closed } = await db.transaction(async (tx) => {
    let opened = 0;
    if (kept.length) {
      const rows = await tx
        .insert(postings)
        .values(
          kept.map(({ p, c }) => ({
            boardId: board.id,
            externalId: p.externalId,
            title: p.title,
            locations: p.locations,
            remote: p.remote,
            workplaceType: p.workplaceType,
            department: p.department,
            descriptionHtml: p.descriptionHtml,
            postingUrl: p.postingUrl,
            applyUrl: p.applyUrl,
            postedAt: p.postedAt,
            salaryMin: p.salary?.min == null ? null : Math.round(p.salary.min),
            salaryMax: p.salary?.max == null ? null : Math.round(p.salary.max),
            salaryCurrency: p.salary?.currency ?? null,
            salaryInterval: p.salary?.interval ?? null,
            language: p.language,
            matchVerdict: c.verdict,
            matchScore: c.score,
            matchReasons: c.reasons,
            intern: c.intern,
            firstSeen: now,
            lastSeen: now,
          })),
        )
        .onConflictDoUpdate({
          target: [postings.boardId, postings.externalId],
          set: {
            ...excluded([
              "title",
              "locations",
              "remote",
              "workplace_type",
              "department",
              "description_html",
              "posting_url",
              "apply_url",
              "posted_at",
              "salary_min",
              "salary_max",
              "salary_currency",
              "salary_interval",
              "language",
              "match_verdict",
              "match_score",
              "match_reasons",
              "intern",
              "last_seen",
            ]),
            missedRuns: 0,
            closedAt: null,
          },
        })
        .returning({ firstSeen: postings.firstSeen });
      opened = rows.filter((r) => r.firstSeen.getTime() === now.getTime()).length;
    }

    // Open postings on this board that were not in this fetch (or no longer match).
    const seenIds = kept.map(({ p }) => p.externalId);
    const missing = and(
      eq(postings.boardId, board.id),
      isNull(postings.closedAt),
      seenIds.length ? notInArray(postings.externalId, seenIds) : undefined,
    );
    const missedRows = await tx
      .update(postings)
      .set({
        missedRuns: sql`${postings.missedRuns} + 1`,
        closedAt: sql`case when ${postings.missedRuns} + 1 >= ${CLOSE_AFTER_MISSED_RUNS} then ${now.toISOString()}::timestamptz else null end`,
      })
      .where(missing)
      .returning({ closedAt: postings.closedAt });
    const closed = missedRows.filter((r) => r.closedAt !== null).length;

    await tx
      .update(boards)
      .set({
        status: "active",
        consecutiveFailures: 0,
        lastError: null,
        lastOkAt: now,
        lastIngestedAt: now,
      })
      .where(eq(boards.id, board.id));

    return { opened, closed };
  });

  return { ...base, ok: true, fetched: fetched.length, kept: kept.length, opened, closed };
}

/** `{ title: sql\`excluded."title"\`, ... }` keyed by the Drizzle property name. */
function excluded(columns: string[]): Record<string, ReturnType<typeof sql.raw>> {
  const byColumn = new Map<string, string>();
  for (const [key, col] of Object.entries(postings)) {
    if (col && typeof col === "object" && "name" in col && typeof col.name === "string") {
      byColumn.set(col.name, key);
    }
  }
  return Object.fromEntries(
    columns.map((name) => {
      const key = byColumn.get(name);
      if (!key) throw new Error(`Unknown postings column: ${name}`);
      return [key, sql.raw(`excluded."${name}"`)];
    }),
  );
}
