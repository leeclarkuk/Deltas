import { eq } from "drizzle-orm";
import { beforeEach, describe, expect, it } from "vitest";
import { BoardNotFoundError } from "@/ats/http";
import type { AdapterRegistry, NormalizedPosting } from "@/ats/types";
import { createPgliteDb, migrateDb, type Db } from "@/db/client";
import { boards, candidates, companies, type Ats } from "@/db/schema";
import { extractBoards, parseAtsUrl } from "@/discovery/ats-url";
import { runDiscovery } from "@/discovery/discover";
import { slugCandidates } from "@/discovery/slugs";
import { verifyCandidate } from "@/discovery/verify";
import { searchBoardsWithXai } from "@/discovery/xai";
import { rejectBoard } from "@/review/review";

describe("parseAtsUrl", () => {
  it.each([
    ["https://boards.greenhouse.io/anthropic/jobs/123", "greenhouse", "anthropic"],
    ["https://job-boards.greenhouse.io/scaleai/jobs/1", "greenhouse", "scaleai"],
    ["https://boards.greenhouse.io/embed/job_board?for=databricks", "greenhouse", "databricks"],
    ["https://jobs.lever.co/palantir/6ed7", "lever", "palantir"],
    ["https://jobs.eu.lever.co/mistral/abc", "lever", "mistral"],
    ["https://jobs.ashbyhq.com/openai/1234", "ashby", "openai"],
    ["https://apply.workable.com/huggingface/j/81B46579FE", "workable", "huggingface"],
    ["https://jobs.smartrecruiters.com/Visa/7440001", "smartrecruiters", "Visa"],
    ["https://bunq.recruitee.com/o/branch-manager", "recruitee", "bunq"],
  ])("%s", (url, ats, slug) => {
    expect(parseAtsUrl(url)).toEqual({ ats, slug });
  });

  it.each(["https://apply.workable.com/j/81B46579FE", "https://example.com/jobs/1", "not a url", "https://www.workable.com/x"])(
    "ignores %s",
    (url) => {
      expect(parseAtsUrl(url)).toBeNull();
    },
  );

  it("extracts distinct boards from text", () => {
    const text = `See https://jobs.ashbyhq.com/openai/1, (https://jobs.ashbyhq.com/OpenAI/2) and "https://jobs.lever.co/palantir/x".`;
    expect(extractBoards(text)).toEqual([
      { ats: "ashby", slug: "OpenAI" },
      { ats: "lever", slug: "palantir" },
    ]);
  });
});

describe("slugCandidates", () => {
  it("joins, hyphenates and drops suffixes", () => {
    expect(slugCandidates("Scale AI")).toEqual(["scaleai", "scale-ai", "scale"]);
    expect(slugCandidates("Hugging Face")).toEqual(["huggingface", "hugging-face"]);
    expect(slugCandidates("Weights & Biases")).toEqual(["weightsandbiases", "weights-and-biases"]);
  });
});

const posting = (title: string): NormalizedPosting => ({
  externalId: title,
  title,
  locations: [],
  remote: false,
  workplaceType: null,
  department: null,
  descriptionHtml: title.includes("Solutions") ? "<p>You will be forward deployed with customers.</p>" : "",
  postingUrl: "https://example.com",
  applyUrl: "https://example.com",
  postedAt: null,
  salary: null,
  language: null,
});

/** Boards keyed "ats:slug"; anything else is a 404. */
function fakeAdapters(boardsByKey: Record<string, string[]>, calls: string[] = []): AdapterRegistry {
  const make = (ats: Ats) => async (slug: string) => {
    calls.push(`${ats}:${slug}`);
    const titles = boardsByKey[`${ats}:${slug}`];
    if (!titles) throw new BoardNotFoundError(slug);
    return titles.map(posting);
  };
  return { greenhouse: make("greenhouse"), lever: make("lever"), ashby: make("ashby"), workable: make("workable"), smartrecruiters: make("smartrecruiters"), recruitee: make("recruitee") };
}

let db: Db;
beforeEach(async () => {
  delete process.env.DATABASE_URL;
  db = await createPgliteDb();
  await migrateDb(db);
});

describe("verifyCandidate", () => {
  const adapters = fakeAdapters({
    "ashby:acme": ["Forward Deployed Engineer", "Accountant"],
    "lever:maybe": ["Solutions Engineer"],
    "workable:none": ["Accountant"],
    "recruitee:empty": [],
  });

  it("adds a board with a matching role, under the source's company name", async () => {
    const r = await verifyCandidate(db, adapters, { ats: "ashby", slug: "acme", source: "names", companyName: "Acme" });
    expect(r).toMatchObject({ outcome: "added", detail: "1/2 match: Forward Deployed Engineer" });
    const [b] = await db.select().from(boards).innerJoin(companies, eq(boards.companyId, companies.id));
    expect(b).toMatchObject({ boards: { ats: "ashby", slug: "acme" }, companies: { name: "Acme" } });
  });

  it("records review, no-match, empty and not-found outcomes without adding boards", async () => {
    const outcomes = [];
    for (const [ats, slug] of [["lever", "maybe"], ["workable", "none"], ["recruitee", "empty"], ["greenhouse", "nope"]] as const) {
      outcomes.push((await verifyCandidate(db, adapters, { ats, slug, source: "test" })).outcome);
    }
    expect(outcomes).toEqual(["review", "no-match", "no-match", "not-found"]);
    expect(await db.select().from(boards)).toHaveLength(0);
    expect((await db.select().from(candidates)).map((c) => c.outcome).sort()).toEqual(["no-match", "no-match", "not-found", "review"]);
  });

  it("skips rejected boards and boards it already has", async () => {
    await rejectBoard(db, "ashby", "ACME", "not a real FDE team");
    expect(await verifyCandidate(db, adapters, { ats: "ashby", slug: "acme", source: "t" })).toMatchObject({
      outcome: "skipped",
      detail: "rejected: not a real FDE team",
    });
  });
});

describe("runDiscovery", () => {
  it("probes names on every ATS, and does not re-check them within 30 days", async () => {
    const calls: string[] = [];
    const adapters = fakeAdapters({ "workable:acme": ["Forward Deployed Engineer"] }, calls);
    let now = new Date("2026-12-01T00:00:00Z");
    const s = await runDiscovery({ db, adapters, sleep: async () => {}, names: ["Acme"], now: () => now });
    expect(s.added.map((r) => `${r.ats}:${r.slug}`)).toEqual(["workable:acme"]);
    expect(calls).toHaveLength(6);

    calls.length = 0;
    now = new Date("2026-12-10T00:00:00Z");
    expect((await runDiscovery({ db, adapters, sleep: async () => {}, names: ["Acme", "Other"], now: () => now })).candidates).toBe(6);
    expect(calls.every((c) => c.endsWith(":other"))).toBe(true);
  });

  it("adds only one board per company and sends the other to review", async () => {
    const adapters = fakeAdapters({
      "greenhouse:acme": ["Forward Deployed Engineer"],
      "ashby:acme": ["Forward Deployed Engineer"],
    });
    const s = await runDiscovery({ db, adapters, sleep: async () => {}, names: ["Acme"] });
    expect(s.added).toHaveLength(1);
    expect(s.review).toHaveLength(1);
    expect(s.review[0]!.detail).toMatch(/^company already has (greenhouse|ashby):acme/);
    expect(await db.select().from(boards)).toHaveLength(1);
  });

  it("retries candidates that errored on the next run", async () => {
    let fail = true;
    const base = fakeAdapters({ "ashby:acme": ["Forward Deployed Engineer"] });
    const adapters = { ...base, ashby: async (slug: string) => (fail ? Promise.reject(new Error("HTTP 429")) : base.ashby(slug)) };
    expect((await runDiscovery({ db, adapters, sleep: async () => {}, names: ["Acme"] })).byOutcome.error).toBe(1);
    fail = false;
    expect((await runDiscovery({ db, adapters, sleep: async () => {}, names: ["Acme"] })).added).toHaveLength(1);
  });

  it("finds a failing board on another ATS and disables the old one", async () => {
    const [c] = await db.insert(companies).values({ name: "Moved Co" }).returning();
    await db.insert(boards).values({ companyId: c!.id, ats: "lever", slug: "movedco", status: "failing", consecutiveFailures: 3 });
    const adapters = fakeAdapters({ "ashby:movedco": ["Forward Deployed Engineer"] });

    const s = await runDiscovery({ db, adapters });
    expect(s.moves.map((m) => `${m.ats}:${m.slug}`)).toEqual(["ashby:movedco"]);
    expect(s.failingBoards).toEqual([]);
    const all = await db.select().from(boards).orderBy(boards.id);
    expect(all.map((b) => [b.ats, b.status, b.companyId])).toEqual([
      ["lever", "disabled", c!.id],
      ["ashby", "active", c!.id],
    ]);
  });

  it("verifies boards found by the xAI search", async () => {
    const fetchImpl = (async () =>
      Response.json({ output: [{ content: [{ text: "https://jobs.ashbyhq.com/found/1\nhttps://example.com/x" }] }] })) as unknown as typeof fetch;
    const adapters = fakeAdapters({ "ashby:found": ["Applied AI Engineer"] });
    const s = await runDiscovery({ db, adapters, sleep: async () => {}, xai: { apiKey: "k", fetchImpl }, checkMoves: false });
    expect(s.added.map((r) => r.source)).toEqual(["xai:Forward Deployed Engineer"]);
  });
});

describe("searchBoardsWithXai", () => {
  it("sends the key and reports HTTP errors", async () => {
    let auth: string | null = null;
    const fetchImpl = (async (_url: string, init: RequestInit) => {
      auth = new Headers(init.headers).get("authorization");
      return new Response("rate limited", { status: 429 });
    }) as unknown as typeof fetch;
    await expect(searchBoardsWithXai("Deployed Engineer", { apiKey: "secret", fetchImpl })).rejects.toThrow("HTTP 429");
    expect(auth).toBe("Bearer secret");
  });
});
