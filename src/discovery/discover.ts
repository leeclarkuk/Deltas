import { eq, sql } from "drizzle-orm";
import type { AdapterRegistry } from "@/ats/types";
import type { Db } from "@/db/client";
import { atsEnum, boards, candidates, companies, rejectedBoards, type Ats } from "@/db/schema";
import { slugCandidates } from "./slugs";
import { verifyCandidate, type CandidateInput, type Outcome, type VerifyResult } from "./verify";
import { SEARCH_TITLES, searchBoardsWithXai, type XaiOptions } from "./xai";

const ALL_ATS = atsEnum.enumValues;
/** Outcomes that are final: never verify these again. */
const FINAL = new Set(["added", "approved", "rejected"]);

export interface DiscoveryOptions {
  db: Db;
  adapters: AdapterRegistry;
  now?: () => Date;
  /** Company names to try as slugs on every ATS. */
  names?: string[];
  /** Run the xAI web search when set. */
  xai?: XaiOptions;
  /** Look for failing boards on other ATS platforms (default true). */
  checkMoves?: boolean;
  /** Re-check a candidate that did not match after this many days (default 30). */
  recheckAfterDays?: number;
  timeBudgetMs?: number;
  concurrency?: number;
  log?: (message: string) => void;
}

export interface FailingBoard {
  ats: Ats;
  slug: string;
  company: string;
  consecutiveFailures: number;
  lastError: string | null;
}

export interface DiscoverySummary {
  candidates: number;
  verified: number;
  skippedForTime: number;
  byOutcome: Partial<Record<Outcome, number>>;
  added: VerifyResult[];
  review: VerifyResult[];
  moves: VerifyResult[];
  failingBoards: FailingBoard[];
  sourceErrors: string[];
}

const key = (ats: string, slug: string) => `${ats}:${slug.toLowerCase()}`;

export async function runDiscovery(opts: DiscoveryOptions): Promise<DiscoverySummary> {
  const { db, adapters, now = () => new Date(), timeBudgetMs = 240_000, concurrency = 12 } = opts;
  const log = opts.log ?? (() => {});
  const deadline = Date.now() + timeBudgetMs;
  const sourceErrors: string[] = [];

  const failingBoards: FailingBoard[] = (
    await db
      .select({
        ats: boards.ats,
        slug: boards.slug,
        companyId: boards.companyId,
        company: companies.name,
        consecutiveFailures: boards.consecutiveFailures,
        lastError: boards.lastError,
      })
      .from(boards)
      .innerJoin(companies, eq(boards.companyId, companies.id))
      .where(eq(boards.status, "failing"))
  ).map(({ companyId, ...b }) => ({ ...b, companyId }));

  // 1. Gather candidates. Earlier sources win when two name the same board.
  const inputs: CandidateInput[] = [];
  if (opts.checkMoves ?? true) {
    for (const b of failingBoards as (FailingBoard & { companyId: number })[]) {
      const slugs = [...new Set([b.slug, ...slugCandidates(b.company)])];
      for (const ats of ALL_ATS) {
        for (const slug of slugs) {
          if (ats === b.ats && slug.toLowerCase() === b.slug.toLowerCase()) continue;
          inputs.push({ ats, slug, source: `ats-move:${b.ats}:${b.slug}`, companyName: b.company, companyId: b.companyId });
        }
      }
    }
  }
  if (opts.xai) {
    for (const title of SEARCH_TITLES) {
      try {
        const found = await searchBoardsWithXai(title, opts.xai);
        log(`xai "${title}": ${found.length} boards`);
        inputs.push(...found.map((r) => ({ ...r, source: `xai:${title}` })));
      } catch (err) {
        sourceErrors.push(`xai "${title}": ${err instanceof Error ? err.message : String(err)}`);
      }
    }
  }
  const knownCompanies = new Set(
    (await db.select({ name: companies.name }).from(companies)).map((c) => c.name.toLowerCase()),
  );
  for (const name of opts.names ?? []) {
    // A company with a board is already covered; a move shows up as a failing board.
    if (knownCompanies.has(name.toLowerCase())) continue;
    for (const slug of slugCandidates(name)) {
      for (const ats of ALL_ATS) inputs.push({ ats, slug, source: "names", companyName: name });
    }
  }

  // 2. Drop duplicates, known boards, rejected boards and recently checked candidates.
  const skip = new Set<string>();
  for (const b of await db.select({ ats: boards.ats, slug: boards.slug }).from(boards)) skip.add(key(b.ats, b.slug));
  for (const r of await db.select({ ats: rejectedBoards.ats, slug: rejectedBoards.slug }).from(rejectedBoards)) {
    skip.add(key(r.ats, r.slug));
  }
  const recheckMs = (opts.recheckAfterDays ?? 30) * 86_400_000;
  const nowMs = now().getTime();
  for (const c of await db.select().from(candidates)) {
    const recent = c.verifiedAt && nowMs - c.verifiedAt.getTime() < recheckMs;
    if (FINAL.has(c.outcome ?? "") || recent) skip.add(key(c.ats, c.slug));
  }
  const queue: CandidateInput[] = [];
  for (const input of inputs) {
    const k = key(input.ats, input.slug);
    if (skip.has(k)) continue;
    skip.add(k);
    queue.push(input);
  }
  log(`${inputs.length} candidates, ${queue.length} to verify`);

  // 3. Verify.
  const results: VerifyResult[] = [];
  let next = 0;
  await Promise.all(
    Array.from({ length: Math.min(concurrency, queue.length) }, async () => {
      while (next < queue.length && Date.now() < deadline) {
        const result = await verifyCandidate(db, adapters, queue[next++]!, now());
        if (result.outcome === "added" || result.outcome === "review") {
          log(`${result.outcome}: ${result.ats}:${result.slug} (${result.source}) ${result.detail}`);
        }
        results.push(result);
      }
    }),
  );

  // 4. A failing board found on another ATS has moved: stop fetching the old one.
  const moves = results.filter((r) => r.outcome === "added" && r.source.startsWith("ats-move:"));
  for (const m of moves) {
    const [, oldAts, oldSlug] = m.source.split(":");
    await db
      .update(boards)
      .set({ status: "disabled", lastError: `moved to ${m.ats}:${m.slug}` })
      .where(sql`${boards.ats}::text = ${oldAts} and lower(${boards.slug}) = ${oldSlug!.toLowerCase()}`);
  }

  const byOutcome: Partial<Record<Outcome, number>> = {};
  for (const r of results) byOutcome[r.outcome] = (byOutcome[r.outcome] ?? 0) + 1;
  const movedFrom = new Set(moves.map((m) => m.source.slice("ats-move:".length).toLowerCase()));

  return {
    candidates: queue.length,
    verified: results.length,
    skippedForTime: queue.length - results.length,
    byOutcome,
    added: results.filter((r) => r.outcome === "added"),
    review: results.filter((r) => r.outcome === "review"),
    moves,
    failingBoards: failingBoards
      .filter((b) => !movedFrom.has(key(b.ats, b.slug)))
      .map(({ ats, slug, company, consecutiveFailures, lastError }) => ({ ats, slug, company, consecutiveFailures, lastError })),
    sourceErrors,
  };
}
