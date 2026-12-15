import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { AdapterRegistry } from "@/ats/types";
import { createPgliteDb, migrateDb, type Db } from "@/db/client";
import { boards, companies, runs } from "@/db/schema";
import type { DiscoverySummary } from "@/discovery/discover";
import { ingestBoards } from "@/ingest/ingest";
import { discoveryAlert, ingestAlert, sendAlert } from "@/ops/alert";
import { rejectUnauthorizedCron } from "@/ops/cron";
import { getHealth, STALE_AFTER_MS } from "@/ops/health";
import { recordRun } from "@/ops/runs";

let db: Db;
beforeEach(async () => {
  delete process.env.DATABASE_URL;
  db = await createPgliteDb();
  await migrateDb(db);
});

describe("recordRun", () => {
  it("records a finished run with its summary", async () => {
    expect(await recordRun(db, "ingest", async () => ({ boards: 3, results: [1, 2] }), ({ boards }) => ({ boards }))).toEqual({
      boards: 3,
      results: [1, 2],
    });
    const [r] = await db.select().from(runs);
    expect(r).toMatchObject({ kind: "ingest", ok: true, summary: { boards: 3 }, error: null });
    expect(r!.finishedAt).not.toBeNull();
  });

  it("records a failed run and rethrows", async () => {
    await expect(recordRun(db, "discover", async () => Promise.reject(new Error("boom")))).rejects.toThrow("boom");
    expect((await db.select().from(runs))[0]).toMatchObject({ kind: "discover", ok: false, error: "boom" });
  });
});

describe("ingest alerts", () => {
  it("alerts once, on the run that marks a board failing", async () => {
    const [c] = await db.insert(companies).values({ name: "Acme" }).returning();
    await db.insert(boards).values({ companyId: c!.id, ats: "lever", slug: "acme" });
    const fail = async () => Promise.reject(new Error("HTTP 404"));
    const none = async () => [];
    const adapters: AdapterRegistry = { greenhouse: none, lever: fail, ashby: none, workable: none, smartrecruiters: none, recruitee: none };

    const alerts = [];
    for (let i = 0; i < 5; i++) alerts.push(ingestAlert(await ingestBoards({ db, adapters })));
    expect(alerts.map((a) => a !== null)).toEqual([false, false, true, false, false]);
    expect(alerts[2]).toContain("lever:acme — HTTP 404");
  });
});

describe("sendAlert", () => {
  const original = process.env.ALERT_WEBHOOK_URL;
  afterEach(() => {
    if (original === undefined) delete process.env.ALERT_WEBHOOK_URL;
    else process.env.ALERT_WEBHOOK_URL = original;
  });

  it("does nothing without a webhook", async () => {
    delete process.env.ALERT_WEBHOOK_URL;
    expect(await sendAlert("hi")).toBe(false);
  });

  it("posts text for Slack and content for Discord", async () => {
    let body: unknown;
    const fetchImpl = (async (_: string, init: RequestInit) => ((body = JSON.parse(String(init.body))), new Response("ok"))) as unknown as typeof fetch;
    expect(await sendAlert("hello", { webhookUrl: "https://hooks.example/x", fetchImpl })).toBe(true);
    expect(body).toEqual({ text: "hello", content: "hello" });
  });

  it("never throws", async () => {
    const fetchImpl = (async () => Promise.reject(new Error("offline"))) as unknown as typeof fetch;
    expect(await sendAlert("x", { webhookUrl: "https://hooks.example/x", fetchImpl })).toBe(false);
  });
});

describe("discoveryAlert", () => {
  it("summarises the week", () => {
    const summary: DiscoverySummary = {
      candidates: 10,
      verified: 8,
      skippedForTime: 2,
      byOutcome: { added: 1 },
      added: [{ ats: "ashby", slug: "acme", source: "names", companyName: "Acme", outcome: "added", detail: "" }],
      review: [],
      moves: [],
      failingBoards: [{ ats: "lever", slug: "gone", company: "Gone", consecutiveFailures: 4, lastError: "404" }],
      sourceErrors: [],
    };
    const text = discoveryAlert(summary, 3);
    expect(text).toContain("verified 8 of 10");
    expect(text).toContain("• Acme (ashby:acme)");
    expect(text).toContain("Waiting for review: 3.");
    expect(text).toContain("Failing boards: 1 (lever:gone).");
    expect(text).toContain("Not reached this run: 2");
  });
});

describe("getHealth", () => {
  it("is unhealthy before the first ingest, healthy after, and stale later", async () => {
    expect((await getHealth(db)).problems).toEqual(["no ingest has finished yet"]);
    await recordRun(db, "ingest", async () => ({}));
    expect(await getHealth(db)).toMatchObject({ ok: true, problems: [] });
    const later = new Date(Date.now() + STALE_AFTER_MS + 60_000);
    expect((await getHealth(db, later)).problems[0]).toMatch(/^last ingest finished at/);
  });

  it("flags many failing boards", async () => {
    await recordRun(db, "ingest", async () => ({}));
    const [c] = await db.insert(companies).values({ name: "Acme" }).returning();
    await db.insert(boards).values([
      { companyId: c!.id, ats: "lever", slug: "a", status: "failing" },
      { companyId: c!.id, ats: "lever", slug: "b" },
    ]);
    expect(await getHealth(db)).toMatchObject({ ok: false, problems: ["1 of 2 boards failing"], boards: { active: 1, failing: 1 } });
  });
});

describe("rejectUnauthorizedCron", () => {
  const original = process.env.CRON_SECRET;
  afterEach(() => {
    if (original === undefined) delete process.env.CRON_SECRET;
    else process.env.CRON_SECRET = original;
  });

  it("checks the bearer token", async () => {
    process.env.CRON_SECRET = "s3cret";
    expect(rejectUnauthorizedCron(new Request("https://x"))?.status).toBe(401);
    expect(rejectUnauthorizedCron(new Request("https://x", { headers: { authorization: "Bearer wrong" } }))?.status).toBe(401);
    expect(rejectUnauthorizedCron(new Request("https://x", { headers: { authorization: "Bearer s3cret" } }))).toBeNull();
  });
});
