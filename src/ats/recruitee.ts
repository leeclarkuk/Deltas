import { z } from "zod";
import { fetchJson, type FetchJsonOptions } from "./http";
import type { NormalizedPosting } from "./types";

const Offer = z.object({
  id: z.number(),
  title: z.string(),
  status: z.string().nullish(),
  careers_url: z.string(),
  careers_apply_url: z.string().nullish(),
  location: z.string().nullish(),
  locations: z
    .array(z.object({ city: z.string().nullish(), state: z.string().nullish(), country: z.string().nullish() }))
    .nullish(),
  remote: z.boolean().nullish(),
  hybrid: z.boolean().nullish(),
  on_site: z.boolean().nullish(),
  department: z.string().nullish(),
  published_at: z.string().nullish(),
  created_at: z.string().nullish(),
  description: z.string().nullish(),
  requirements: z.string().nullish(),
  salary: z
    .object({
      min: z.union([z.number(), z.string()]).nullish(),
      max: z.union([z.number(), z.string()]).nullish(),
      period: z.string().nullish(),
      currency: z.string().nullish(),
    })
    .nullish(),
});

const Board = z.object({ offers: z.array(Offer) });

export function boardUrl(slug: string): string {
  // Recruitee boards live on a per-company subdomain; keep the slug to hostname characters.
  if (!/^[a-z0-9-]+$/i.test(slug)) throw new Error(`Invalid Recruitee slug: ${slug}`);
  return `https://${slug}.recruitee.com/api/offers/`;
}

export async function fetchRecruitee(slug: string, opts?: FetchJsonOptions): Promise<NormalizedPosting[]> {
  return parseRecruitee(await fetchJson(boardUrl(slug), opts));
}

export function parseRecruitee(json: unknown): NormalizedPosting[] {
  return Board.parse(json)
    .offers.filter((o) => !o.status || o.status === "published")
    .map((o) => {
      const listed = (o.locations ?? [])
        .map((l) => [l.city, l.state, l.country].filter((p) => p?.trim()).join(", "))
        .filter(Boolean);
      const locations = listed.length ? listed : o.location ? [o.location] : [];
      const posted = o.published_at ?? o.created_at;
      return {
        externalId: String(o.id),
        title: o.title.trim(),
        locations: [...new Set(locations)],
        remote: Boolean(o.remote),
        workplaceType: o.remote ? "remote" : o.hybrid ? "hybrid" : o.on_site ? "on-site" : null,
        department: o.department ?? null,
        descriptionHtml: [o.description, o.requirements].filter(Boolean).join(""),
        postingUrl: o.careers_url,
        applyUrl: o.careers_apply_url ?? o.careers_url,
        // "2026-12-15 10:26:39 UTC"
        postedAt: posted ? new Date(posted.replace(" UTC", "Z").replace(" ", "T")) : null,
        salary: salaryFrom(o.salary),
        language: null,
      };
    });
}

function salaryFrom(s: z.infer<typeof Offer>["salary"]): NormalizedPosting["salary"] {
  const num = (v: number | string | null | undefined) => {
    const n = typeof v === "string" ? Number(v) : v;
    return n == null || Number.isNaN(n) ? null : n;
  };
  const min = num(s?.min);
  const max = num(s?.max);
  if (min == null && max == null) return null;
  return { min, max, currency: s?.currency ?? null, interval: s?.period ?? null };
}
