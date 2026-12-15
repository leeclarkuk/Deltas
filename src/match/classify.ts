import { htmlToText } from "@/lib/html";

export type Verdict = "match" | "maybe" | "reject";

export interface Classification {
  verdict: Verdict;
  score: number;
  reasons: string[];
}

export interface ClassifyInput {
  title: string;
  descriptionHtml: string;
  language: string | null;
}

/**
 * Titles that name the role outright. "engineer(ing)?" lets managers through,
 * e.g. "Manager, Applied AI Engineering" or "Head of Forward Deployed Engineering".
 */
const STRONG_TITLES: [RegExp, string][] = [
  [/\bforward deployed\b/, "title: forward deployed"],
  [/\bfde\b/, "title: FDE"],
  [/\bdeployed engineer(ing)?\b/, "title: deployed engineer"],
  [/\bapplied ai engineer(ing)?\b/, "title: applied AI engineer"],
  [/\bai deployment engineer(ing)?\b/, "title: AI deployment engineer"],
  [/\bdeployment strateg(ist|y)\b/, "title: deployment strategist"],
];

/** Titles that are sometimes FDE roles. They need evidence in the description. */
const AMBIGUOUS_TITLES: [RegExp, string][] = [
  [/\bsolutions? (engineer|architect)(ing)?\b/, "title: solutions engineer"],
  [/\bcustomer engineer(ing)?\b/, "title: customer engineer"],
  [/\bfield engineer(ing)?\b/, "title: field engineer"],
  [/\bimplementation engineer(ing)?\b/, "title: implementation engineer"],
  [/\bdeployment engineer(ing)?\b/, "title: deployment engineer"],
];

/** Roles that mention FDE but are not FDE work: recruiting, sales, marketing. */
const NEGATIVE_TITLES: [RegExp, string][] = [
  [/\b(recruit\w*|sourcer|talent (partner|acquisition))\b/, "title: recruiting"],
  [/\b(account executive|account manager|sales (representative|development)|business development)\b/, "title: sales"],
  [/\bmarketing\b/, "title: marketing"],
];

const DESCRIPTION_EVIDENCE =
  /forward[\s-]deployed|embed(ded)? (directly )?(with|in|alongside) (our )?customers|on[\s-]?site with customers/i;

export function normalizeTitle(title: string): string {
  return title
    .toLowerCase()
    .replace(/[-_/]+/g, " ")
    .replace(/[^\p{L}\p{N}\s,&()]+/gu, " ")
    .replace(/\s+/g, " ")
    .trim();
}

export function classify(input: ClassifyInput): Classification {
  const title = normalizeTitle(input.title);

  for (const [re, reason] of NEGATIVE_TITLES) {
    if (re.test(title)) return { verdict: "reject", score: 0, reasons: [reason] };
  }

  const strong = STRONG_TITLES.filter(([re]) => re.test(title)).map(([, r]) => r);
  const ambiguous = strong.length ? [] : AMBIGUOUS_TITLES.filter(([re]) => re.test(title)).map(([, r]) => r);
  if (!strong.length && !ambiguous.length) return { verdict: "reject", score: 0, reasons: ["title: no match"] };

  const text = htmlToText(input.descriptionHtml);
  const language = languageCheck(input.title, text, input.language);
  if (!language.english) return { verdict: "reject", score: 0, reasons: [language.reason] };

  if (strong.length) return { verdict: "match", score: 1, reasons: strong };
  if (DESCRIPTION_EVIDENCE.test(text)) {
    return { verdict: "maybe", score: 0.5, reasons: [...ambiguous, "description: FDE evidence"] };
  }
  return { verdict: "reject", score: 0, reasons: [...ambiguous, "description: no FDE evidence"] };
}

const ENGLISH_FUNCTION_WORDS = new Set(
  "the and to of a in you we with for our is are will on as be your an or at this that by from have who".split(" "),
);

/** English only. Trust the ATS language field, else look at the words themselves. */
export function languageCheck(
  title: string,
  text: string,
  atsLanguage: string | null,
): { english: boolean; reason: string } {
  if (atsLanguage && !/^en\b/i.test(atsLanguage)) {
    return { english: false, reason: `language: ${atsLanguage} (from ATS)` };
  }
  // Letters outside Latin scripts in the title (CJK, Cyrillic, Arabic, ...).
  if (/[^\p{Script=Latin}\P{L}]/u.test(title)) {
    return { english: false, reason: "language: non-Latin title" };
  }
  const words = text.toLowerCase().match(/\p{L}+/gu) ?? [];
  if (words.length < 80) return { english: true, reason: "language: too short to tell" };
  const hits = words.filter((w) => ENGLISH_FUNCTION_WORDS.has(w)).length;
  const ratio = hits / words.length;
  return ratio >= 0.12
    ? { english: true, reason: "language: english" }
    : { english: false, reason: `language: not english (${ratio.toFixed(2)})` };
}
