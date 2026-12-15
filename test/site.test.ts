import { describe, expect, it } from "vitest";
import { daysAgo, formatAge, formatSalary, isNew, summarizeLocations } from "@/lib/format";
import { isRemoteLocation, regionsOf } from "@/lib/regions";
import { groupRoles, roleTitle, type PostingRow } from "@/lib/roles";
import { sanitizeDescription } from "@/lib/sanitize";

describe("roleTitle", () => {
  it.each([
    ["Deployed Engineer (Atlanta)", ["Atlanta, GA"], "Deployed Engineer"],
    ["Forward Deployed Engineer, APJ", [], "Forward Deployed Engineer"],
    ["Forward Deployed Engineer - Dublin", ["Dublin"], "Forward Deployed Engineer"],
    ["Forward Deployed Engineer, Integrations - EU/UK", [], "Forward Deployed Engineer, Integrations"],
    ["Deployed Architect, Professional Services (London)", ["London"], "Deployed Architect, Professional Services"],
    ["Applied AI Engineer, Cyber | Tokyo", ["Tokyo"], "Applied AI Engineer, Cyber"],
    ["Forward Deployed Engineer (FDE), Cyber - NYC", ["New York, NY"], "Forward Deployed Engineer (FDE), Cyber"],
    // Not places: teams, languages, other qualifiers.
    ["Forward Deployed Engineer, Privy", ["New York Privy HQ"], "Forward Deployed Engineer, Privy"],
    ["Deployment Strategist - Japan Commercial", ["Tokyo"], "Deployment Strategist - Japan Commercial"],
    ["Forward Deployed Engineer - London (Spanish-speaking)", ["London"], "Forward Deployed Engineer - London (Spanish-speaking)"],
    ["Forward Deployed Engineer (FDE)", [], "Forward Deployed Engineer (FDE)"],
    // Never the whole title.
    ["London", ["London"], "London"],
  ])("%s", (title, locations, expected) => {
    expect(roleTitle(title, locations)).toBe(expected);
  });
});

const row = (id: number, title: string, locations: string[], extra: Partial<PostingRow> = {}): PostingRow => ({
  id,
  companyId: 1,
  company: "Acme",
  title,
  locations,
  remote: false,
  intern: false,
  postedAt: null,
  firstSeen: new Date(Date.UTC(2026, 11, id)),
  salaryMin: null,
  salaryMax: null,
  salaryCurrency: null,
  salaryInterval: null,
  ...extra,
});

describe("groupRoles", () => {
  it("groups one role across cities, newest first, and merges what it knows", () => {
    const roles = groupRoles([
      row(1, "Forward Deployed Engineer - London", ["London, UK"], { salaryMin: 100_000, salaryMax: 120_000, salaryCurrency: "USD" }),
      row(3, "Forward Deployed Engineer - NYC", ["New York, NY"], { remote: true, salaryMin: 150_000, salaryMax: 200_000, salaryCurrency: "USD" }),
      row(2, "Deployment Strategist", ["Paris"]),
      row(4, "Forward Deployed Engineer", ["Berlin"], { companyId: 2, company: "Other" }),
    ]);
    expect(roles.map((r) => [r.company, r.title, r.postings.map((p) => p.id)])).toEqual([
      ["Other", "Forward Deployed Engineer", [4]],
      ["Acme", "Forward Deployed Engineer", [3, 1]],
      ["Acme", "Deployment Strategist", [2]],
    ]);
    expect(roles[1]).toMatchObject({
      locations: ["New York, NY", "London, UK"],
      regions: ["us", "uk"],
      remote: true,
      salary: { min: 100_000, max: 200_000, currency: "USD" },
    });
  });

  it("sorts by the board's posting date, not when we first saw the role", () => {
    const seen = new Date("2026-12-15T10:00:00Z");
    const roles = groupRoles([
      row(1, "Forward Deployed Engineer", ["London"], { postedAt: new Date("2026-08-03T00:00:00Z"), firstSeen: seen }),
      row(2, "Deployment Strategist", ["Paris"], { postedAt: new Date("2026-12-10T00:00:00Z"), firstSeen: seen }),
      row(3, "Solutions Architect", ["Berlin"], { firstSeen: new Date("2026-12-12T00:00:00Z") }),
    ]);
    expect(roles.map((r) => [r.title, r.postedAt.toISOString().slice(0, 10)])).toEqual([
      ["Solutions Architect", "2026-12-12"],
      ["Deployment Strategist", "2026-12-10"],
      ["Forward Deployed Engineer", "2026-08-03"],
    ]);
  });

  it("drops the salary when currencies differ", () => {
    const [r] = groupRoles([
      row(1, "FDE - London", ["London"], { salaryMin: 1, salaryCurrency: "GBP" }),
      row(2, "FDE - NYC", ["NYC"], { salaryMin: 1, salaryCurrency: "USD" }),
    ]);
    expect(r!.salary).toBeNull();
  });
});

describe("regions", () => {
  it.each([
    ["San Francisco, CA", ["us"]],
    ["Remote (US)", ["us"]],
    ["London, United Kingdom", ["uk"]],
    ["Paris, Île-de-France, France", ["europe"]],
    ["Gurugram", ["apac"]],
    ["Kuwait City, Kuwait", ["mea"]],
    ["São Paulo", ["latam"]],
    ["Toronto, ON", ["canada"]],
    ["Hybrid", []],
  ])("%s", (location, expected) => {
    expect(regionsOf(location)).toEqual(expected);
  });

  it("reads remote", () => {
    expect(isRemoteLocation("Distributed")).toBe(true);
    expect(isRemoteLocation("Remote - EMEA")).toBe(true);
    expect(isRemoteLocation("Remington, VA")).toBe(false);
  });
});

describe("format", () => {
  it("formats salaries", () => {
    expect(formatSalary({ min: 200_000, max: 250_000, currency: "USD", interval: "1 YEAR" })).toBe("$200K–$250K");
    expect(formatSalary({ min: 90_000, max: null, currency: "EUR", interval: "year" })).toBe("€90K");
    expect(formatSalary({ min: 45, max: 60, currency: "USD", interval: "per-hour-wage" })).toBe("$45–$60/hr");
    expect(formatSalary({ min: 5_000, max: 6_000, currency: "USD", interval: "1 MONTH" })).toBeNull();
    expect(formatSalary(null)).toBeNull();
  });

  it("summarizes locations", () => {
    expect(summarizeLocations(["San Francisco, CA", "New York, NY"])).toBe("San Francisco, New York");
    expect(summarizeLocations(["A", "B", "C"])).toBe("A, B, C");
    expect(summarizeLocations(["A", "B", "C", "D"])).toBe("A, B +2");
  });

  it("says how long ago a role was posted", () => {
    const now = new Date("2026-12-15T12:00:00Z");
    const at = (iso: string) => formatAge(new Date(iso), now);
    expect(at("2026-12-15T08:00:00Z")).toBe("Today");
    expect(at("2026-12-16T08:00:00Z")).toBe("Today");
    expect(at("2026-12-14T08:00:00Z")).toBe("1 day ago");
    expect(at("2026-12-02T12:00:00Z")).toBe("13 days ago");
    expect(at("2026-12-01T12:00:00Z")).toBe("2 weeks ago");
    expect(at("2026-10-17T12:00:00Z")).toBe("8 weeks ago");
    expect(at("2026-08-03T00:00:00Z")).toBe("4 months ago");
    expect(at("2025-12-01T00:00:00Z")).toBe("1 year ago");
    expect(at("2009-12-05T00:00:00Z")).toBe("17 years ago");
    expect(daysAgo(new Date("2026-12-01T12:00:00Z"), now)).toBe(14);
  });

  it("marks roles new for a week", () => {
    const now = new Date("2026-12-15T00:00:00Z");
    expect(isNew(new Date("2026-12-09T00:00:00Z"), now)).toBe(true);
    expect(isNew(new Date("2026-12-07T00:00:00Z"), now)).toBe(false);
  });
});

describe("sanitizeDescription", () => {
  it("keeps structure and drops everything else", () => {
    const html = sanitizeDescription(
      `<h2 style="color:red">About</h2><p class="x" onclick="evil()">Hi <a href="javascript:alert(1)">x</a> <a href="https://acme.com">site</a></p>` +
        `<script>alert(1)</script><img src="x" onerror="evil()"><p></p><div>Block</div><ul><li>One</li></ul>`,
    );
    expect(html).toBe(
      `<h3>About</h3><p>Hi <a target="_blank" rel="noopener noreferrer nofollow">x</a> ` +
        `<a href="https://acme.com" target="_blank" rel="noopener noreferrer nofollow">site</a></p><p>Block</p><ul><li>One</li></ul>`,
    );
  });
});
