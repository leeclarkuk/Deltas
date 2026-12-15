import { z } from "zod";
import { BoardNotFoundError, fetchJson, type FetchJsonOptions } from "./http";
import type { NormalizedPosting } from "./types";

const Posting = z.object({
  id: z.string(),
  text: z.string(),
  hostedUrl: z.string(),
  applyUrl: z.string().nullish(),
  createdAt: z.number().nullish(),
  description: z.string().nullish(),
  lists: z.array(z.object({ text: z.string(), content: z.string() })).nullish(),
  additional: z.string().nullish(),
  workplaceType: z.string().nullish(),
  categories: z
    .object({
      location: z.string().nullish(),
      allLocations: z.array(z.string()).nullish(),
      team: z.string().nullish(),
      department: z.string().nullish(),
    })
    .nullish(),
  salaryRange: z
    .object({
      min: z.number().nullish(),
      max: z.number().nullish(),
      currency: z.string().nullish(),
      interval: z.string().nullish(),
    })
    .nullish(),
});

const Board = z.array(Posting);

const HOSTS = ["https://api.lever.co", "https://api.eu.lever.co"];

export function boardUrl(slug: string, host = HOSTS[0]): string {
  return `${host}/v0/postings/${encodeURIComponent(slug)}?mode=json`;
}

/** Tries the global API, then the EU instance, which hosts some companies. */
export async function fetchLever(slug: string, opts?: FetchJsonOptions): Promise<NormalizedPosting[]> {
  let notFound: unknown;
  for (const host of HOSTS) {
    try {
      return parseLever(await fetchJson(boardUrl(slug, host), opts));
    } catch (err) {
      if (!(err instanceof BoardNotFoundError)) throw err;
      notFound = err;
    }
  }
  throw notFound;
}

export function parseLever(json: unknown): NormalizedPosting[] {
  return Board.parse(json).map((p) => {
    const c = p.categories;
    const locations = c?.allLocations?.length ? c.allLocations : c?.location ? [c.location] : [];
    const workplaceType = p.workplaceType && p.workplaceType !== "unspecified" ? p.workplaceType : null;
    const lists = (p.lists ?? [])
      .map((l) => `<h3>${l.text}</h3><ul>${l.content}</ul>`)
      .join("");
    const s = p.salaryRange;
    return {
      externalId: p.id,
      title: p.text.trim(),
      locations,
      remote: workplaceType === "remote" || locations.some((l) => /remote/i.test(l)),
      workplaceType,
      department: c?.team ?? c?.department ?? null,
      descriptionHtml: [p.description ?? "", lists, p.additional ?? ""].join(""),
      postingUrl: p.hostedUrl,
      applyUrl: p.applyUrl ?? p.hostedUrl,
      postedAt: p.createdAt ? new Date(p.createdAt) : null,
      salary: s ? { min: s.min ?? null, max: s.max ?? null, currency: s.currency ?? null, interval: s.interval ?? null } : null,
      language: null,
    };
  });
}
