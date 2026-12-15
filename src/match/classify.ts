import { htmlToText } from "@/lib/html";
import { detectLanguage } from "./language";

export type Verdict = "match" | "maybe" | "reject";

export interface Classification {
  verdict: Verdict;
  score: number;
  reasons: string[];
  intern: boolean;
}

export interface ClassifyInput {
  title: string;
  descriptionHtml: string;
  language: string | null;
}

/**
 * Titles that name the role. "engineer(ing)?" lets managers through,
 * e.g. "Manager, Applied AI Engineering" or "Head of Forward Deployed Engineering".
 */
const STRONG: [RegExp, string][] = [
  [/\bforward deploy(ed|ment)\b/, "forward deployed"],
  [/\bfde\b/, "FDE"],
  [/\bdeployed (\w+ ){0,3}(engineer|architect)(ing)?\b/, "deployed engineer"],
  [/\b(engineer|architect) deployed\b/, "deployed engineer"],
  [/\bapplied ai engineer(ing|s)?\b/, "applied AI engineer"],
  [/\bai deployment engineer(ing)?\b/, "AI deployment engineer"],
  [/\bdeployment strateg(ist|y)\b/, "deployment strategist"],
];

/** Titles that are sometimes FDE roles. They need evidence in the description, and go to review. */
const AMBIGUOUS: [RegExp, string][] = [
  [/\bsolutions? (engineer|architect)(ing)?\b/, "solutions engineer"],
  [/\bcustomer engineer(ing)?\b/, "customer engineer"],
  [/\bfield engineer(ing)?\b/, "field engineer"],
  [/\bimplementation engineer(ing)?\b/, "implementation engineer"],
  [/\bdeployment engineer(ing)?\b/, "deployment engineer"],
];

/** Roles that mention FDE work without being it. */
const NEGATIVE: [RegExp, string][] = [
  [/\b(recruit\w*|sourcer|talent (partner|acquisition))\b/, "recruiting"],
  [/\b(account executive|account manager|sales (representative|development)|business development)\b/, "sales"],
  [/\bmarketing\b/, "marketing"],
];

/** "Forward deployed" professionals who are not engineers: banker, lawyer, investor... */
const PROFESSION =
  /\b(bankers?|banking|lawyers?|attorneys?|counsel|investors?|investment professional|equity research|asset management|wealth management|sales (and|&) trading|corporate development|consultants?|finance engineers?|accountants?)\b/;

/** A title that is engineering work, or an FD role adjacent to it. */
const ROLE_FAMILY =
  /\b(engineer(ing|s)?|developer|architect(ure|s)?|scientist|research(er)?|builder|product manager|program manager|strateg(ist|y)|manager|lead|head|director)\b/;

/** Technical titles that a bracketed "(Forward Deployed)" can qualify. */
const TECHNICAL = /\b(engineer(ing|s)?|developer|architect|scientist|researcher|technical staff)\b/;

const INTERN = /\b(intern|internship|co op)\b/;

const DESCRIPTION_EVIDENCE =
  /forward[\s-]deployed|embed(ded)? (directly )?(with|in|alongside) (our )?customers|on[\s-]?site with customers/i;

export function normalizeTitle(title: string): string {
  return title
    .toLowerCase()
    .replace(/[-_/–—|]+/g, " ")
    .replace(/[^\p{L}\p{N}\s,&()]+/gu, " ")
    .replace(/\s+/g, " ")
    .trim();
}

/** The title outside brackets, and the text inside them. */
export function splitTitle(normalized: string): { main: string; bracketed: string } {
  const bracketed = [...normalized.matchAll(/\(([^)]*)\)/g)].map((m) => m[1]).join(" ");
  const main = normalized.replace(/\([^)]*\)/g, " ").replace(/\s+/g, " ").trim();
  return { main, bracketed };
}

const hits = (patterns: [RegExp, string][], text: string) =>
  patterns.filter(([re]) => re.test(text)).map(([, reason]) => reason);

type TitleStage =
  | { kind: "reject"; reason: string }
  | { kind: "strong"; reasons: string[] }
  | { kind: "ambiguous"; reasons: string[] };

/** Everything the title alone decides. */
function titleStage(title: string): TitleStage {
  const { main, bracketed } = splitTitle(title);

  const negative = hits(NEGATIVE, main);
  if (negative.length) return { kind: "reject", reason: `title: ${negative[0]}` };

  // The main title decides. Brackets count only when they qualify a technical main title,
  // e.g. "Senior Data Scientist (Forward Deployed)", not "Growth Strategist (Deployment Strategist)".
  let strong = hits(STRONG, main).map((r) => `title: ${r}`);
  if (!strong.length && TECHNICAL.test(main)) {
    strong = hits(STRONG, bracketed).map((r) => `title (brackets): ${r}`);
  }

  if (strong.length) {
    const profession = main.match(PROFESSION);
    if (profession && !ROLE_FAMILY.test(main.replace(profession[0], " "))) {
      return { kind: "reject", reason: `title: forward deployed ${profession[0]}, not engineering` };
    }
    return { kind: "strong", reasons: strong };
  }

  const ambiguous = hits(AMBIGUOUS, main).map((r) => `title: ${r}`);
  return ambiguous.length ? { kind: "ambiguous", reasons: ambiguous } : { kind: "reject", reason: "title: no match" };
}

/**
 * True when the title could match once the description is known. Adapters use this to
 * skip fetching descriptions that cannot change the verdict.
 */
export function titleCouldMatch(title: string): boolean {
  return titleStage(normalizeTitle(title)).kind !== "reject";
}

export function classify(input: ClassifyInput): Classification {
  const title = normalizeTitle(input.title);
  const intern = INTERN.test(title);
  const reject = (reason: string): Classification => ({ verdict: "reject", score: 0, reasons: [reason], intern });

  const stage = titleStage(title);
  if (stage.kind === "reject") return reject(stage.reason);
  const strong = stage.kind === "strong" ? stage.reasons : [];
  const ambiguous = stage.kind === "ambiguous" ? stage.reasons : [];

  const text = htmlToText(input.descriptionHtml);
  const language = englishCheck(input.title, text, input.language);
  if (!language.english) return reject(language.reason);

  if (strong.length) {
    const score = strong.some((r) => r.startsWith("title:")) ? 1 : 0.9;
    return { verdict: "match", score, reasons: strong, intern };
  }
  if (DESCRIPTION_EVIDENCE.test(text)) {
    return { verdict: "maybe", score: 0.5, reasons: [...ambiguous, "description: FDE evidence"], intern };
  }
  return reject(`${ambiguous[0]}; description: no FDE evidence`);
}

/** English only. Trust the ATS language field, then the title's script, then the description. */
export function englishCheck(
  title: string,
  text: string,
  atsLanguage: string | null,
): { english: boolean; reason: string } {
  if (atsLanguage && !/^en\b/i.test(atsLanguage)) {
    return { english: false, reason: `language: ${atsLanguage} (from ATS)` };
  }
  if (/[^\p{Script=Latin}\P{L}]/u.test(title)) {
    return { english: false, reason: "language: non-Latin title" };
  }
  const detected = detectLanguage(text);
  return detected.english
    ? { english: true, reason: `language: ${detected.language}` }
    : { english: false, reason: `language: ${detected.language}` };
}
