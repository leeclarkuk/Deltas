import type { Ats } from "@/db/schema";

export interface BoardRef {
  ats: Ats;
  slug: string;
}

/** Path segments that are part of an ATS's own URLs, never a company slug. */
const NOT_SLUGS = new Set(["embed", "j", "jobs", "api", "v1", "o", "careers", "search"]);

/** The board a job URL belongs to, or null if it is not on a supported ATS. */
export function parseAtsUrl(raw: string): BoardRef | null {
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    return null;
  }
  const host = url.hostname.toLowerCase();
  const segments = url.pathname.split("/").filter(Boolean);
  const first = segments[0] ? safeDecode(segments[0]) : undefined;
  const ok = (ats: Ats, slug: string | null | undefined): BoardRef | null =>
    slug && /^[\w.-]+$/.test(slug) && !NOT_SLUGS.has(slug.toLowerCase()) ? { ats, slug } : null;

  if (host === "boards.greenhouse.io" || host === "job-boards.greenhouse.io" || host === "job-boards.eu.greenhouse.io") {
    if (first === "embed") return ok("greenhouse", url.searchParams.get("for"));
    return ok("greenhouse", first);
  }
  if (host === "boards-api.greenhouse.io") return ok("greenhouse", segments[2]);
  if (host === "jobs.lever.co" || host === "jobs.eu.lever.co") return ok("lever", first);
  if (host === "jobs.ashbyhq.com") return ok("ashby", first);
  if (host === "apply.workable.com") return ok("workable", first);
  if (host.endsWith(".workable.com") && host.split(".").length === 3 && host !== "www.workable.com") {
    return ok("workable", host.split(".")[0]);
  }
  if (host === "jobs.smartrecruiters.com" || host === "careers.smartrecruiters.com") return ok("smartrecruiters", first);
  if (host.endsWith(".recruitee.com") && host.split(".").length === 3) return ok("recruitee", host.split(".")[0]);
  return null;
}

/** Every distinct board linked from a block of text (search results, JSON, HTML). */
export function extractBoards(text: string): BoardRef[] {
  const found = new Map<string, BoardRef>();
  for (const match of text.matchAll(/https?:\/\/[^\s"'<>()\\\]]+/g)) {
    const ref = parseAtsUrl(match[0].replace(/[.,;:!?]+$/, ""));
    if (ref) found.set(`${ref.ats}:${ref.slug.toLowerCase()}`, ref);
  }
  return [...found.values()];
}

function safeDecode(s: string): string {
  try {
    return decodeURIComponent(s);
  } catch {
    return s;
  }
}
