import { eq } from "drizzle-orm";
import { beforeEach, describe, expect, it } from "vitest";
import type { AdapterRegistry, NormalizedPosting } from "@/ats/types";
import { createPgliteDb, migrateDb, type Db } from "@/db/client";
import { boards, companies, postings } from "@/db/schema";
import { ingestBoards } from "@/ingest/ingest";

const posting = (id: string, title = "Forward Deployed Engineer"): NormalizedPosting => ({
  externalId: id,
  title,
  locations: ["London"],
  remote: false,
  workplaceType: null,
  department: null,
  descriptionHtml: "<p>Work with customers.</p>",
  postingUrl: `https://example.com/${id}`,
  applyUrl: `https://example.com/${id}/apply`,
  postedAt: null,
  salary: { min: 100000.4, max: null, currency: "USD", interval: "1 YEAR" },
  language: null,
});

let db: Db;
let current: NormalizedPosting[] | Error;
const adapters: AdapterRegistry = {
  greenhouse: async () => {
    if (current instanceof Error) throw current;
    return current;
  },
  lever: async () => [],
  ashby: async () => [],
  workable: async () => [],
  smartrecruiters: async () => [],
  recruitee: async () => [],
};
let clock = 0;
const run = () =>
  ingestBoards({ db, adapters, now: () => new Date(Date.UTC(2026, 0, 1, clock++)) });

beforeEach(async () => {
  delete process.env.DATABASE_URL;
  db = await createPgliteDb();
  await migrateDb(db);
  const [c] = await db.insert(companies).values({ name: "Acme" }).returning();
  await db.insert(boards).values({ companyId: c!.id, ats: "greenhouse", slug: "acme" });
  clock = 0;
});

const open = async () =>
  (await db.select().from(postings)).filter((p) => p.closedAt === null).map((p) => p.externalId).sort();

describe("ingestBoards", () => {
  it("keeps only matching postings and stores them", async () => {
    current = [posting("1"), posting("2", "Office Manager")];
    const s = await run();
    expect(s).toMatchObject({ boards: 1, ok: 1, opened: 1, closed: 0 });
    const [p] = await db.select().from(postings);
    expect(p).toMatchObject({ externalId: "1", matchVerdict: "match", salaryMin: 100000, missedRuns: 0 });
  });

  it("closes a posting only after it is missing twice, and reopens it", async () => {
    current = [posting("1"), posting("2")];
    await run();
    const firstSeen = (await db.select().from(postings).where(eq(postings.externalId, "2")))[0]!.firstSeen;

    current = [posting("1")];
    expect((await run()).closed).toBe(0);
    expect(await open()).toEqual(["1", "2"]);

    expect((await run()).closed).toBe(1);
    expect(await open()).toEqual(["1"]);

    current = [posting("1"), posting("2")];
    const s = await run();
    expect(s.opened).toBe(0);
    expect(await open()).toEqual(["1", "2"]);
    const reopened = (await db.select().from(postings).where(eq(postings.externalId, "2")))[0]!;
    expect(reopened).toMatchObject({ missedRuns: 0, closedAt: null, firstSeen });
  });

  it("leaves postings alone when the fetch fails, and marks the board failing after 3", async () => {
    current = [posting("1")];
    await run();
    current = new Error("HTTP 500");
    for (let i = 0; i < 3; i++) expect((await run()).failed).toBe(1);
    expect(await open()).toEqual(["1"]);
    const [b] = await db.select().from(boards);
    expect(b).toMatchObject({ status: "failing", consecutiveFailures: 3, lastError: "HTTP 500" });

    current = [posting("1")];
    await run();
    const [after] = await db.select().from(boards);
    expect(after).toMatchObject({ status: "active", consecutiveFailures: 0, lastError: null });
  });

  it("skips disabled boards and handles an empty board", async () => {
    current = [];
    expect((await run()).ok).toBe(1);
    await db.update(boards).set({ status: "disabled" });
    expect((await run()).boards).toBe(0);
  });

  it("stores the intern tag", async () => {
    current = [posting("1", "Forward Deployed Engineer Intern (Summer 2027)")];
    await run();
    const [p] = await db.select().from(postings);
    expect(p!.intern).toBe(true);
  });

  it("deduplicates repeated postings in one fetch", async () => {
    current = [posting("1"), posting("1")];
    expect((await run()).opened).toBe(1);
  });
});
