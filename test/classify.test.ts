import { describe, expect, it } from "vitest";
import { classify } from "@/match/classify";
import { detectLanguage } from "@/match/language";

const english = "<p>" + "You will work with our customers and the team to build and ship software for them. ".repeat(10) + "</p>";
const german =
  "<p>" + "Du arbeitest direkt mit unseren Kunden zusammen und entwickelst die Software für sie. ".repeat(10) + "</p>";
const french = "Vous travaillez avec nos clients et vous êtes au cœur de la mission pour une équipe qui livre. ".repeat(10);
const japanese = "当社はお客様のために最先端のソフトウェアを開発し、現場で直接導入を支援します。".repeat(20);

const run = (title: string, descriptionHtml = english, language: string | null = null) =>
  classify({ title, descriptionHtml, language });

describe("classify", () => {
  it.each([
    "Forward Deployed Engineer",
    "Forward-Deployed Engineer",
    "Senior Forward Deployed Software Engineer, Public Sector",
    "AI Engineer - FDE (Forward Deployed Engineer)",
    "Deployed Engineer (UK)",
    "Deployed Architect, Professional Services (London)",
    "Site Reliability Engineer - Deployed, Connected Warfare",
    "Applied AI Engineer, Enterprise",
    "AI deployment engineer (West)",
    "Deployment Strategist",
    "Forward Deployed Engineer (FDE), Legal-SF",
    "Forward Deployed Engineer (FDE), Financial Services- NYC",
    // Adjacent forward deployed roles.
    "Forward Deployed Product Manager, Enterprise",
    "Technical Program Manager, Forward Deployed Engineering",
    "Forward Deployed Research Scientist",
    // Managers.
    "Manager, Forward Deployed Engineering - NYC",
    "Head of Forward Deployed Engineering",
    "Manager, Applied AI Engineering (Megas)",
    // Brackets that qualify a technical main title.
    "Senior Data Scientist (Forward Deployed)",
    "Member of Technical Staff (Applied AI Engineer, Agent Capabilities)",
  ])("lists %s", (title) => {
    expect(run(title).verdict).toBe("match");
  });

  it.each([
    ["Software Engineer, Backend", "no match"],
    ["Software Engineer, Applied AI", "no match"],
    ["Product Manager, Deployed Optical Systems", "no match"],
    ["Recruiter, Forward Deployed Engineering", "recruiting"],
    ["Account Executive, Forward Deployed", "sales"],
    ["Forward Deployed Banker, EMEA", "banker"],
    ["Forward Deployed Lawyer", "lawyer"],
    ["Forward Deployed Finance Engineer, Buyout", "finance engineer"],
    ["Forward Deployed, Equity Research", "equity research"],
    ["Growth Strategist, Enterprise (Deployment Strategist)", "no match"],
  ])("rejects %s (%s)", (title, reason) => {
    const c = run(title);
    expect(c.verdict).toBe("reject");
    expect(c.reasons.join(" ")).toContain(reason);
  });

  it("sends ambiguous titles to review only with description evidence", () => {
    expect(run("Solutions Engineer", "<p>You will be forward deployed with our customers.</p>").verdict).toBe("maybe");
    expect(run("Solutions Engineer", english).verdict).toBe("reject");
  });

  it("tags internships", () => {
    expect(run("Forward Deployed Software Engineer, Internship")).toMatchObject({ verdict: "match", intern: true });
    expect(run("Forward Deployed Engineer Intern (Summer 2027)").intern).toBe(true);
    expect(run("Forward Deployed Engineer, Internal Tools").intern).toBe(false);
  });

  it("lists English postings only", () => {
    expect(run("Forward Deployed Engineer", english, "de").verdict).toBe("reject");
    expect(run("Forward Deployed Engineer (m/w/d)", german).verdict).toBe("reject");
    expect(run("Forward Deployed Engineer", french).verdict).toBe("reject");
    expect(run("Forward Deployed Engineer", english.slice(0, 200) + japanese).verdict).toBe("reject");
    expect(run("シニアフォワードデプロイドエンジニア FDE").verdict).toBe("reject");
    expect(run("Forward Deployed Engineer", english, "en-GB").verdict).toBe("match");
  });
});

describe("detectLanguage", () => {
  it("treats short text as English", () => {
    expect(detectLanguage("Build things.")).toEqual({ english: true, language: "unknown" });
  });

  it("accepts postings with full English and French versions", () => {
    expect(detectLanguage(english + french).english).toBe(true);
  });

  it("names the language it found", () => {
    expect(detectLanguage(german).language).toBe("de");
    expect(detectLanguage(japanese).language).toBe("non-latin");
  });
});
