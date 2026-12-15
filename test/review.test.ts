import { beforeEach, describe, expect, it } from "vitest";
import type { AdapterRegistry, NormalizedPosting } from "@/ats/types";
import { createPgliteDb, migrateDb, type Db } from "@/db/client";
import { boards, companies, postings } from "@/db/schema";
import { ingestBoards } from "@/ingest/ingest";
import { approveBoard, parseBoardRef, rejectBoard, reviewPosting, reviewQueue, unrejectBoard } from "@/review/review";

const maybe: NormalizedPosting = {
  externalId: "1",
  title: "Solutions Engineer",
  locations: [],
  remote: false,
  workplaceType: null,
  department: null,
  descriptionHtml: "<p>You will be forward deployed with our customers.</p>",
  postingUrl: "https://example.com/1",
  applyUrl: "https://example.com/1",
  postedAt: null,
  salary: null,
  language: null,
};
const none = async () => [];
const adapters: AdapterRegistry = { greenhouse: async () => [maybe], lever: none, ashby: none, workable: none, smartrecruiters: none, recruitee: none };

let db: Db;
beforeEach(async () => {
  delete process.env.DATABASE_URL;
  db = await createPgliteDb();
  await migrateDb(db);
});

describe("review", () => {
  it("queues maybe postings, and a decision survives the next ingest", async () => {
    const [c] = await db.insert(companies).values({ name: "Acme" }).returning();
    await db.insert(boards).values({ companyId: c!.id, ats: "greenhouse", slug: "acme" });
    await ingestBoards({ db, adapters });

    const q = await reviewQueue(db);
    expect(q.postings.map((p) => p.title)).toEqual(["Solutions Engineer"]);

    await reviewPosting(db, q.postings[0]!.id, "match", "embedded with customers");
    await ingestBoards({ db, adapters });
    const [p] = await db.select().from(postings);
    expect(p).toMatchObject({ matchVerdict: "maybe", reviewVerdict: "match", reviewNote: "embedded with customers" });
    expect((await reviewQueue(db)).postings).toEqual([]);
  });

  it("rejecting a board disables it; approving brings it back", async () => {
    const id = await approveBoard(db, "ashby", "acme", "Acme");
    await rejectBoard(db, "ashby", "Acme", "sales team");
    expect((await db.select().from(boards))[0]).toMatchObject({ id, status: "disabled" });
    await expect(rejectBoard(db, "ashby", "acme", " ")).rejects.toThrow("reason");

    expect(await unrejectBoard(db, "ashby", "acme")).toBe(true);
    await approveBoard(db, "ashby", "acme");
    expect((await db.select().from(boards))[0]).toMatchObject({ id, status: "active" });
  });

  it("parses ats:slug", () => {
    expect(parseBoardRef("ashby:openai")).toEqual({ ats: "ashby", slug: "openai" });
    expect(() => parseBoardRef("myspace:x")).toThrow("ats:slug");
  });
});
