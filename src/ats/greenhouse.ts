import { z } from "zod";
import { decodeEntities } from "@/lib/html";
import { fetchJson, type FetchJsonOptions } from "./http";
import type { NormalizedPosting } from "./types";

const Job = z.object({
  id: z.union([z.number(), z.string()]),
  title: z.string(),
  absolute_url: z.string(),
  location: z.object({ name: z.string().nullish() }).nullish(),
  content: z.string().nullish(),
  first_published: z.string().nullish(),
  updated_at: z.string().nullish(),
  language: z.string().nullish(),
  departments: z.array(z.object({ name: z.string() })).nullish(),
  offices: z.array(z.object({ name: z.string() })).nullish(),
  metadata: z
    .array(z.object({ name: z.string().nullish(), value: z.unknown() }))
    .nullish(),
});

const Board = z.object({ jobs: z.array(Job) });

export function boardUrl(slug: string): string {
  return `https://boards-api.greenhouse.io/v1/boards/${encodeURIComponent(slug)}/jobs?content=true`;
}

export async function fetchGreenhouse(slug: string, opts?: FetchJsonOptions): Promise<NormalizedPosting[]> {
  return parseGreenhouse(await fetchJson(boardUrl(slug), opts));
}

export function parseGreenhouse(json: unknown): NormalizedPosting[] {
  return Board.parse(json).jobs.map((job) => {
    const locations = splitLocations(job.location?.name);
    const locationType = job.metadata?.find((m) => m.name?.toLowerCase() === "location type")?.value;
    const workplaceType = typeof locationType === "string" ? locationType : null;
    const remote =
      /remote/i.test(workplaceType ?? "") || locations.some((l) => /remote/i.test(l));
    const postedAt = job.first_published ?? job.updated_at;
    return {
      externalId: String(job.id),
      title: job.title.trim(),
      locations,
      remote,
      workplaceType,
      department: job.departments?.[0]?.name ?? null,
      descriptionHtml: decodeEntities(job.content ?? ""),
      postingUrl: job.absolute_url,
      applyUrl: job.absolute_url,
      postedAt: postedAt ? new Date(postedAt) : null,
      salary: null,
      language: job.language ?? null,
    };
  });
}

function splitLocations(name: string | null | undefined): string[] {
  if (!name) return [];
  return name
    .split(/\s*[|;]\s*/)
    .map((s) => s.trim())
    .filter(Boolean);
}
