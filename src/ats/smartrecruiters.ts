import { z } from "zod";
import { fetchJson, type FetchJsonOptions } from "./http";
import type { NormalizedPosting } from "./types";

const API = "https://api.smartrecruiters.com/v1/companies";
const PAGE_SIZE = 100;
/** Stop paging after this many postings; the largest employers list tens of thousands. */
const MAX_POSTINGS = 3000;
const DETAIL_CONCURRENCY = 4;

const Location = z.object({
  city: z.string().nullish(),
  region: z.string().nullish(),
  country: z.string().nullish(),
  remote: z.boolean().nullish(),
  hybrid: z.boolean().nullish(),
  fullLocation: z.string().nullish(),
});

const Summary = z.object({
  id: z.string(),
  name: z.string(),
  releasedDate: z.string().nullish(),
  location: Location.nullish(),
  department: z.object({ label: z.string().nullish() }).nullish(),
});

const Page = z.object({ totalFound: z.number(), content: z.array(Summary) });

const Section = z.object({ title: z.string().nullish(), text: z.string().nullish() }).nullish();
const Detail = z.object({
  postingUrl: z.string().nullish(),
  applyUrl: z.string().nullish(),
  language: z.object({ code: z.string().nullish() }).nullish(),
  jobAd: z
    .object({
      sections: z
        .object({ jobDescription: Section, qualifications: Section, additionalInformation: Section })
        .partial()
        .nullish(),
    })
    .nullish(),
});

export interface SmartRecruitersOptions extends FetchJsonOptions {
  /** Fetch the full posting only for titles that pass (default: every posting). */
  wantDetails?: (title: string) => boolean;
}

/**
 * The list endpoint has no descriptions, so details cost one request per posting.
 * Note: an unknown company returns an empty list, not a 404.
 */
export async function fetchSmartRecruiters(slug: string, opts: SmartRecruitersOptions = {}): Promise<NormalizedPosting[]> {
  const base = `${API}/${encodeURIComponent(slug)}/postings`;
  const summaries: z.infer<typeof Summary>[] = [];
  for (let offset = 0; offset < MAX_POSTINGS; offset += PAGE_SIZE) {
    const page = Page.parse(await fetchJson(`${base}?limit=${PAGE_SIZE}&offset=${offset}`, opts));
    summaries.push(...page.content);
    if (page.content.length < PAGE_SIZE || summaries.length >= page.totalFound) break;
  }

  const wanted = summaries.filter((s) => opts.wantDetails?.(s.name) ?? true);
  const details = new Map<string, z.infer<typeof Detail>>();
  let next = 0;
  await Promise.all(
    Array.from({ length: Math.min(DETAIL_CONCURRENCY, wanted.length) }, async () => {
      while (next < wanted.length) {
        const s = wanted[next++]!;
        details.set(s.id, Detail.parse(await fetchJson(`${base}/${encodeURIComponent(s.id)}`, opts)));
      }
    }),
  );

  return summaries.map((s) => normalize(slug, s, details.get(s.id)));
}

export function normalize(
  slug: string,
  s: z.infer<typeof Summary>,
  d: z.infer<typeof Detail> | undefined,
): NormalizedPosting {
  const loc = s.location;
  const location = loc?.fullLocation || [loc?.city, loc?.region, loc?.country].filter(Boolean).join(", ");
  const sections = d?.jobAd?.sections;
  const descriptionHtml = [sections?.jobDescription, sections?.qualifications, sections?.additionalInformation]
    .filter((x) => x?.text)
    .map((x) => (x!.title ? `<h3>${x!.title}</h3>${x!.text}` : x!.text))
    .join("");
  const postingUrl = d?.postingUrl ?? `https://jobs.smartrecruiters.com/${encodeURIComponent(slug)}/${encodeURIComponent(s.id)}`;
  return {
    externalId: s.id,
    title: s.name.trim(),
    locations: location ? [location] : [],
    remote: Boolean(loc?.remote),
    workplaceType: loc?.remote ? "remote" : loc?.hybrid ? "hybrid" : null,
    department: s.department?.label ?? null,
    descriptionHtml,
    postingUrl,
    applyUrl: d?.applyUrl ?? postingUrl,
    postedAt: s.releasedDate ? new Date(s.releasedDate) : null,
    salary: null,
    language: d?.language?.code ?? null,
  };
}
