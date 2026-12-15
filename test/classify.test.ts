import { describe, expect, it } from "vitest";
import { classify, languageCheck } from "@/match/classify";

const english = "<p>" + "You will work with our customers and the team to build and ship software for them. ".repeat(10) + "</p>";
const german =
  "<p>" + "Du arbeitest direkt mit unseren Kunden zusammen und entwickelst Software für komplexe Probleme. ".repeat(10) + "</p>";

const run = (title: string, descriptionHtml = english, language: string | null = null) =>
  classify({ title, descriptionHtml, language }).verdict;

describe("classify", () => {
  it.each([
    "Forward Deployed Engineer",
    "Forward-Deployed Engineer",
    "Senior Forward Deployed Software Engineer, Public Sector",
    "AI Engineer - FDE (Forward Deployed Engineer)",
    "Deployed Engineer (UK)",
    "Applied AI Engineer, Enterprise",
    "AI deployment engineer (West)",
    "Deployment Strategist",
    // Managers are included.
    "Manager, Forward Deployed Engineering - NYC",
    "Head of Forward Deployed Engineering",
    "Forward Deployed Engineering Manager",
    "Engineering Manager, Applied AI Engineering",
  ])("matches %s", (title) => {
    expect(run(title)).toBe("match");
  });

  it.each([
    "Software Engineer, Backend",
    "Deployment Manager",
    "Recruiter, Forward Deployed Engineering",
    "Account Executive, Forward Deployed",
    "Product Marketing Manager, Applied AI",
  ])("rejects %s", (title) => {
    expect(run(title)).toBe("reject");
  });

  it("sends ambiguous titles to review only with description evidence", () => {
    expect(run("Solutions Engineer", "<p>You will be forward deployed with our customers.</p>")).toBe("maybe");
    expect(run("Solutions Engineer", english)).toBe("reject");
  });

  it("rejects non-English postings", () => {
    expect(run("Forward Deployed Engineer", english, "de")).toBe("reject");
    expect(run("Forward Deployed Engineer (m/w/d)", german)).toBe("reject");
    expect(run("フォワードデプロイドエンジニア FDE")).toBe("reject");
    expect(run("Forward Deployed Engineer", english, "en-GB")).toBe("match");
  });
});

describe("languageCheck", () => {
  it("assumes English for short descriptions", () => {
    expect(languageCheck("FDE", "Build things.", null).english).toBe(true);
  });
});
