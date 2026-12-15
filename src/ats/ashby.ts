import { z } from "zod";
import { fetchJson, type FetchJsonOptions } from "./http";
import type { NormalizedPosting, Salary } from "./types";

const Component = z.object({
  compensationType: z.string(),
  interval: z.string().nullish(),
  currencyCode: z.string().nullish(),
  minValue: z.number().nullish(),
  maxValue: z.number().nullish(),
});

const Job = z.object({
  id: z.string(),
  title: z.string(),
  department: z.string().nullish(),
  team: z.string().nullish(),
  location: z.string().nullish(),
  secondaryLocations: z.array(z.object({ location: z.string() })).nullish(),
  publishedAt: z.string().nullish(),
  isListed: z.boolean().nullish(),
  isRemote: z.boolean().nullish(),
  workplaceType: z.string().nullish(),
  jobUrl: z.string(),
  applyUrl: z.string().nullish(),
  descriptionHtml: z.string().nullish(),
  compensation: z.object({ summaryComponents: z.array(Component).nullish() }).nullish(),
});

const Board = z.object({ jobs: z.array(Job) });

export function boardUrl(slug: string): string {
  return `https://api.ashbyhq.com/posting-api/job-board/${encodeURIComponent(slug)}?includeCompensation=true`;
}

export async function fetchAshby(slug: string, opts?: FetchJsonOptions): Promise<NormalizedPosting[]> {
  return parseAshby(await fetchJson(boardUrl(slug), opts));
}

export function parseAshby(json: unknown): NormalizedPosting[] {
  return Board.parse(json)
    .jobs.filter((j) => j.isListed !== false)
    .map((j) => {
      const locations = [j.location, ...(j.secondaryLocations ?? []).map((s) => s.location)]
        .filter((l): l is string => Boolean(l?.trim()))
        .map((l) => l.trim());
      return {
        externalId: j.id,
        title: j.title.trim(),
        locations: [...new Set(locations)],
        remote: Boolean(j.isRemote) || j.workplaceType === "Remote",
        workplaceType: j.workplaceType ?? null,
        department: j.department ?? j.team ?? null,
        descriptionHtml: j.descriptionHtml ?? "",
        postingUrl: j.jobUrl,
        applyUrl: j.applyUrl ?? j.jobUrl,
        postedAt: j.publishedAt ? new Date(j.publishedAt) : null,
        salary: salaryFrom(j.compensation?.summaryComponents ?? []),
        language: null,
      };
    });
}

function salaryFrom(components: z.infer<typeof Component>[]): Salary | null {
  const s = components.find((c) => c.compensationType === "Salary");
  if (!s || (s.minValue == null && s.maxValue == null)) return null;
  return {
    min: s.minValue ?? null,
    max: s.maxValue ?? null,
    currency: s.currencyCode ?? null,
    interval: s.interval ?? null,
  };
}
