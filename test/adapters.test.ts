import { describe, expect, it } from "vitest";
import { parseAshby } from "@/ats/ashby";
import { parseGreenhouse } from "@/ats/greenhouse";
import { BoardNotFoundError, fetchJson, retryAfterMs } from "@/ats/http";
import { parseLever } from "@/ats/lever";

describe("parseGreenhouse", () => {
  const json = {
    jobs: [
      {
        id: 123,
        title: " Forward Deployed Engineer ",
        absolute_url: "https://job-boards.greenhouse.io/acme/jobs/123",
        location: { name: "San Francisco, CA | Remote - US" },
        content: "&lt;p&gt;Work with customers &amp;amp; ship.&lt;/p&gt;",
        first_published: "2026-10-19T11:17:24-04:00",
        language: "en",
        departments: [{ name: "Engineering" }],
        metadata: [{ name: "Location Type", value: "Hybrid" }],
      },
    ],
  };

  it("normalizes a job", () => {
    const [p] = parseGreenhouse(json);
    expect(p).toMatchObject({
      externalId: "123",
      title: "Forward Deployed Engineer",
      locations: ["San Francisco, CA", "Remote - US"],
      remote: true,
      workplaceType: "Hybrid",
      department: "Engineering",
      descriptionHtml: "<p>Work with customers &amp; ship.</p>",
      language: "en",
      salary: null,
    });
    expect(p!.postedAt?.toISOString()).toBe("2026-10-19T15:17:24.000Z");
  });

  it("rejects a response without jobs", () => {
    expect(() => parseGreenhouse({ nope: [] })).toThrow();
  });
});

describe("parseLever", () => {
  it("joins description, lists and additional, and reads salary", () => {
    const [p] = parseLever([
      {
        id: "abc",
        text: "Deployment Strategist",
        hostedUrl: "https://jobs.lever.co/acme/abc",
        applyUrl: "https://jobs.lever.co/acme/abc/apply",
        createdAt: 1786469891368,
        description: "<p>Intro</p>",
        lists: [{ text: "You will", content: "<li>Ship</li>" }],
        additional: "<p>Benefits</p>",
        workplaceType: "remote",
        categories: { location: "London", allLocations: ["London", "Paris"], team: "Business" },
        salaryRange: { min: 100000, max: 150000, currency: "GBP", interval: "per-year-salary" },
      },
    ]);
    expect(p).toMatchObject({
      externalId: "abc",
      locations: ["London", "Paris"],
      remote: true,
      department: "Business",
      descriptionHtml: "<p>Intro</p><h3>You will</h3><ul><li>Ship</li></ul><p>Benefits</p>",
      salary: { min: 100000, max: 150000, currency: "GBP", interval: "per-year-salary" },
    });
  });
});

describe("parseAshby", () => {
  it("skips unlisted jobs, merges locations and reads the salary component", () => {
    const out = parseAshby({
      jobs: [
        {
          id: "1",
          title: "Applied AI Engineer",
          location: "New York, NY",
          secondaryLocations: [{ location: "Remote (US)" }, { location: "New York, NY" }],
          isListed: true,
          isRemote: false,
          workplaceType: "Hybrid",
          jobUrl: "https://jobs.ashbyhq.com/acme/1",
          descriptionHtml: "<p>x</p>",
          compensation: {
            summaryComponents: [
              { compensationType: "EquityPercentage", interval: "NONE" },
              { compensationType: "Salary", interval: "1 YEAR", currencyCode: "USD", minValue: 200000, maxValue: 250000 },
            ],
          },
        },
        { id: "2", title: "Hidden", isListed: false, jobUrl: "https://jobs.ashbyhq.com/acme/2" },
      ],
    });
    expect(out).toHaveLength(1);
    expect(out[0]).toMatchObject({
      locations: ["New York, NY", "Remote (US)"],
      remote: false,
      applyUrl: "https://jobs.ashbyhq.com/acme/1",
      salary: { min: 200000, max: 250000, currency: "USD", interval: "1 YEAR" },
    });
  });
});

describe("fetchJson", () => {
  const respond = (status: number, body: unknown = {}) =>
    (async () => new Response(JSON.stringify(body), { status })) as unknown as typeof fetch;

  it("throws BoardNotFoundError on 404 without retrying", async () => {
    let calls = 0;
    const impl = (async () => (calls++, new Response("", { status: 404 }))) as unknown as typeof fetch;
    await expect(fetchJson("https://x", { fetchImpl: impl })).rejects.toBeInstanceOf(BoardNotFoundError);
    expect(calls).toBe(1);
  });

  it("retries once on 5xx", async () => {
    let calls = 0;
    const impl = (async () => (calls++ === 0 ? new Response("", { status: 503 }) : new Response("[1]"))) as unknown as typeof fetch;
    await expect(fetchJson("https://x", { fetchImpl: impl })).resolves.toEqual([1]);
    expect(calls).toBe(2);
  });

  it("waits out 429s, using Retry-After, then gives up after 3", async () => {
    const waits: number[] = [];
    const sleep = async (ms: number) => void waits.push(ms);
    let calls = 0;
    const limited = (async () => (calls++, new Response("", { status: 429, headers: calls === 1 ? { "retry-after": "5" } : {} }))) as unknown as typeof fetch;
    await expect(fetchJson("https://x", { fetchImpl: limited, sleep })).rejects.toThrow("HTTP 429");
    expect(calls).toBe(4);
    expect(waits).toEqual([5000, 4000, 8000]);

    waits.length = 0;
    const zero = (async () => new Response("", { status: 429, headers: { "retry-after": "0" } })) as unknown as typeof fetch;
    await expect(fetchJson("https://x", { fetchImpl: zero, sleep })).rejects.toThrow("HTTP 429");
    expect(waits).toEqual([2000, 4000, 8000]);

    let n = 0;
    const thenOk = (async () => (n++ < 2 ? new Response("", { status: 429 }) : new Response("[2]"))) as unknown as typeof fetch;
    await expect(fetchJson("https://x", { fetchImpl: thenOk, sleep })).resolves.toEqual([2]);
  });

  it("reads Retry-After as seconds or a date", () => {
    expect(retryAfterMs("3")).toBe(3000);
    expect(retryAfterMs(new Date(10_000).toUTCString(), 4_000)).toBe(6000);
    expect(retryAfterMs("soon")).toBeNull();
  });

  it("does not retry other 4xx", async () => {
    await expect(fetchJson("https://x", { fetchImpl: respond(403) })).rejects.toThrow("HTTP 403");
  });
});
