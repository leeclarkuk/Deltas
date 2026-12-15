import { and, eq, ne, sql } from "drizzle-orm";
import { BoardNotFoundError } from "@/ats/http";
import type { AdapterRegistry } from "@/ats/types";
import type { Db } from "@/db/client";
import { boards, candidates, companies, rejectedBoards, type Ats } from "@/db/schema";
import { classify } from "@/match/classify";

export type Outcome = "added" | "review" | "no-match" | "not-found" | "error" | "skipped";

export interface CandidateInput {
  ats: Ats;
  slug: string;
  source: string;
  companyName?: string | null;
  /** Attach a new board to this company (an ATS move) instead of finding one by name. */
  companyId?: number;
}

export interface VerifyResult extends CandidateInput {
  outcome: Outcome;
  detail: string;
  boardId?: number;
}

const sameBoard = (table: typeof boards | typeof rejectedBoards | typeof candidates, ats: Ats, slug: string) =>
  and(eq(table.ats, ats), eq(sql`lower(${table.slug})`, slug.toLowerCase()));

/**
 * Fetches a candidate board and adds it when it lists at least one matching role.
 * A board with only "maybe" postings goes to review. Every outcome is recorded in candidates.
 */
export async function verifyCandidate(
  db: Db,
  adapters: AdapterRegistry,
  input: CandidateInput,
  now = new Date(),
): Promise<VerifyResult> {
  const { ats, slug } = input;
  const finish = async (outcome: Outcome, detail: string, boardId?: number): Promise<VerifyResult> => {
    // The unique index is on lower(slug), which Drizzle cannot name as a conflict target.
    await db.execute(sql`
      insert into ${candidates} (ats, slug, source, company_name, found_at, verified_at, outcome, detail)
      values (${ats}::ats, ${slug}, ${input.source}, ${input.companyName ?? null}, ${now.toISOString()}::timestamptz,
              ${now.toISOString()}::timestamptz, ${outcome}, ${detail})
      on conflict (ats, lower(slug)) do update set
        source = excluded.source, verified_at = excluded.verified_at, outcome = excluded.outcome,
        detail = excluded.detail, company_name = coalesce(excluded.company_name, ${candidates}.company_name)`);
    return { ...input, outcome, detail, boardId };
  };

  if ((await db.select({ id: boards.id }).from(boards).where(sameBoard(boards, ats, slug))).length) {
    return { ...input, outcome: "skipped", detail: "already a board" };
  }
  const [rejected] = await db.select().from(rejectedBoards).where(sameBoard(rejectedBoards, ats, slug));
  if (rejected) return { ...input, outcome: "skipped", detail: `rejected: ${rejected.reason}` };

  let postings;
  try {
    postings = await adapters[ats](slug);
  } catch (err) {
    if (err instanceof BoardNotFoundError) return finish("not-found", "404");
    return finish("error", err instanceof Error ? err.message.slice(0, 300) : String(err));
  }
  if (!postings.length) return finish("no-match", "board is empty");

  const verdicts = postings.map((p) => ({ title: p.title, verdict: classify(p).verdict }));
  const matches = verdicts.filter((v) => v.verdict === "match");
  const maybes = verdicts.filter((v) => v.verdict === "maybe");
  const sample = (list: typeof verdicts) => [...new Set(list.map((v) => v.title))].slice(0, 3).join("; ");

  if (matches.length) {
    const summary = `${matches.length}/${postings.length} match: ${sample(matches)}`;
    // One lock per process: the check and the insert must not interleave with another candidate's.
    return withAddLock(async () => {
      const existing = input.companyId === undefined ? await activeBoardForCompany(db, input) : null;
      if (existing) return finish("review", `company already has ${existing}; ${summary}`);
      return finish("added", summary, await addBoard(db, input));
    });
  }
  if (maybes.length) return finish("review", `${maybes.length}/${postings.length} maybe: ${sample(maybes)}`);
  return finish("no-match", `0/${postings.length} match`);
}

let addLock: Promise<unknown> = Promise.resolve();
function withAddLock<T>(fn: () => Promise<T>): Promise<T> {
  const run = addLock.then(fn, fn);
  addLock = run.catch(() => {});
  return run;
}

/**
 * Some companies have boards on two ATS platforms listing the same jobs (Helsing does).
 * A second board for a company is held for review instead of being added.
 */
async function activeBoardForCompany(db: Db, input: CandidateInput): Promise<string | null> {
  const name = input.companyName?.trim() || nameFromSlug(input.slug);
  const [row] = await db
    .select({ ats: boards.ats, slug: boards.slug })
    .from(boards)
    .innerJoin(companies, eq(boards.companyId, companies.id))
    .where(and(eq(sql`lower(${companies.name})`, name.toLowerCase()), ne(boards.status, "disabled")));
  return row ? `${row.ats}:${row.slug}` : null;
}

export async function addBoard(db: Db, input: CandidateInput): Promise<number> {
  let companyId = input.companyId;
  if (companyId === undefined) {
    const name = input.companyName?.trim() || nameFromSlug(input.slug);
    const [existing] = await db
      .select({ id: companies.id })
      .from(companies)
      .where(eq(sql`lower(${companies.name})`, name.toLowerCase()));
    companyId = existing?.id ?? (await db.insert(companies).values({ name }).returning({ id: companies.id }))[0]!.id;
  }
  const [board] = await db
    .insert(boards)
    .values({ companyId, ats: input.ats, slug: input.slug })
    .onConflictDoNothing()
    .returning({ id: boards.id });
  if (board) return board.id;
  return (await db.select({ id: boards.id }).from(boards).where(sameBoard(boards, input.ats, input.slug)))[0]!.id;
}

/** "scale-ai" -> "Scale Ai". A fallback only; sources usually supply the real name. */
export function nameFromSlug(slug: string): string {
  return slug
    .split(/[-_.]+/)
    .filter(Boolean)
    .map((w) => w[0]!.toUpperCase() + w.slice(1))
    .join(" ");
}
