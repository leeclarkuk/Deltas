import { z } from "zod";
import { fetchJson, type FetchJsonOptions } from "./http";
import type { NormalizedPosting } from "./types";

const Location = z.object({
  city: z.string().nullish(),
  region: z.string().nullish(),
  country: z.string().nullish(),
  hidden: z.boolean().nullish(),
});

const Job = z.object({
  shortcode: z.string(),
  title: z.string(),
  url: z.string(),
  application_url: z.string().nullish(),
  telecommuting: z.boolean().nullish(),
  department: z.string().nullish(),
  published_on: z.string().nullish(),
  created_at: z.string().nullish(),
  city: z.string().nullish(),
  state: z.string().nullish(),
  country: z.string().nullish(),
  locations: z.array(Location).nullish(),
  description: z.string().nullish(),
  requirements: z.string().nullish(),
  benefits: z.string().nullish(),
});

const Board = z.object({ name: z.string().nullish(), jobs: z.array(Job) });

export function boardUrl(slug: string): string {
  return `https://apply.workable.com/api/v1/widget/accounts/${encodeURIComponent(slug)}?details=true`;
}

export async function fetchWorkable(slug: string, opts?: FetchJsonOptions): Promise<NormalizedPosting[]> {
  return parseWorkable(await fetchJson(boardUrl(slug), opts));
}

export function parseWorkable(json: unknown): NormalizedPosting[] {
  return Board.parse(json).jobs.map((j) => {
    const fromList = (j.locations ?? [])
      .filter((l) => !l.hidden)
      .map((l) => place(l.city, l.region, l.country))
      .filter(Boolean);
    const locations = fromList.length ? fromList : [place(j.city, j.state, j.country)].filter(Boolean);
    const posted = j.published_on ?? j.created_at;
    return {
      externalId: j.shortcode,
      title: j.title.trim(),
      locations: [...new Set(locations)],
      remote: Boolean(j.telecommuting),
      workplaceType: j.telecommuting ? "remote" : null,
      department: j.department || null,
      descriptionHtml: [j.description, j.requirements, j.benefits].filter(Boolean).join(""),
      postingUrl: j.url,
      applyUrl: j.application_url ?? j.url,
      postedAt: posted ? new Date(posted) : null,
      salary: null,
      language: null,
    };
  });
}

function place(...parts: (string | null | undefined)[]): string {
  return parts.filter((p) => p?.trim()).join(", ");
}
