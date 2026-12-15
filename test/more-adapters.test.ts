import { describe, expect, it } from "vitest";
import { parseRecruitee } from "@/ats/recruitee";
import { fetchSmartRecruiters } from "@/ats/smartrecruiters";
import { parseWorkable } from "@/ats/workable";

describe("parseWorkable", () => {
  it("normalizes a job and joins description sections", () => {
    const [p] = parseWorkable({
      name: "Acme",
      jobs: [
        {
          shortcode: "AB12",
          title: "Forward Deployed Engineer ",
          url: "https://apply.workable.com/j/AB12",
          application_url: "https://apply.workable.com/j/AB12/apply",
          telecommuting: true,
          department: "Engineering",
          published_on: "2026-05-29",
          locations: [
            { city: "Paris", region: "Île-de-France", country: "France", hidden: false },
            { city: "Secret", country: "X", hidden: true },
          ],
          description: "<p>A</p>",
          requirements: "<p>B</p>",
        },
      ],
    });
    expect(p).toMatchObject({
      externalId: "AB12",
      title: "Forward Deployed Engineer",
      locations: ["Paris, Île-de-France, France"],
      remote: true,
      descriptionHtml: "<p>A</p><p>B</p>",
      applyUrl: "https://apply.workable.com/j/AB12/apply",
    });
  });
});

describe("parseRecruitee", () => {
  it("skips unpublished offers and reads salary and dates", () => {
    const out = parseRecruitee({
      offers: [
        {
          id: 7,
          title: "Deployment Strategist",
          status: "published",
          careers_url: "https://acme.recruitee.com/o/ds",
          careers_apply_url: "https://acme.recruitee.com/o/ds/c/new",
          locations: [{ city: "Amsterdam", country: "Netherlands" }],
          hybrid: true,
          published_at: "2026-12-15 10:26:39 UTC",
          description: "<p>A</p>",
          requirements: "<p>B</p>",
          salary: { min: "90000", max: 120000, period: "year", currency: "EUR" },
        },
        { id: 8, title: "Draft", status: "draft", careers_url: "https://acme.recruitee.com/o/x" },
      ],
    });
    expect(out).toHaveLength(1);
    expect(out[0]).toMatchObject({
      externalId: "7",
      locations: ["Amsterdam, Netherlands"],
      workplaceType: "hybrid",
      descriptionHtml: "<p>A</p><p>B</p>",
      salary: { min: 90000, max: 120000, currency: "EUR", interval: "year" },
    });
    expect(out[0]!.postedAt?.toISOString()).toBe("2026-12-15T10:26:39.000Z");
  });
});

describe("fetchSmartRecruiters", () => {
  const summary = (id: string, name: string) => ({ id, name, releasedDate: "2026-12-02T13:23:09.172Z", location: { city: "London", country: "gb", remote: false } });

  it("pages through the list and fetches details only for wanted titles", async () => {
    const calls: string[] = [];
    const page1 = Array.from({ length: 100 }, (_, i) => summary(`a${i}`, "Accountant"));
    const fake = (async (url: string) => {
      calls.push(url);
      if (url.includes("offset=0")) return Response.json({ totalFound: 101, content: page1 });
      if (url.includes("offset=100")) return Response.json({ totalFound: 101, content: [summary("fde", "Forward Deployed Engineer")] });
      if (url.endsWith("/postings/fde")) {
        return Response.json({
          postingUrl: "https://jobs.smartrecruiters.com/acme/fde",
          applyUrl: "https://jobs.smartrecruiters.com/acme/fde?apply",
          language: { code: "en" },
          jobAd: { sections: { jobDescription: { title: "The role", text: "<p>Ship</p>" } } },
        });
      }
      return new Response("", { status: 500 });
    }) as unknown as typeof fetch;

    const out = await fetchSmartRecruiters("acme", { fetchImpl: fake, wantDetails: (t) => t.includes("Forward") });
    expect(out).toHaveLength(101);
    expect(calls.filter((c) => c.includes("/postings/")).length).toBe(1);
    expect(out.find((p) => p.externalId === "fde")).toMatchObject({
      descriptionHtml: "<h3>The role</h3><p>Ship</p>",
      language: "en",
      applyUrl: "https://jobs.smartrecruiters.com/acme/fde?apply",
    });
    expect(out[0]!.descriptionHtml).toBe("");
  });
});
