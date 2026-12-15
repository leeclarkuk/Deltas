import type { Ats } from "@/db/schema";

/** One job posting in the shape every ATS adapter returns. */
export interface NormalizedPosting {
  externalId: string;
  title: string;
  locations: string[];
  remote: boolean;
  workplaceType: string | null;
  department: string | null;
  descriptionHtml: string;
  postingUrl: string;
  applyUrl: string;
  postedAt: Date | null;
  salary: Salary | null;
  /** ISO 639-1 code when the ATS reports it (Greenhouse does), else null. */
  language: string | null;
}

export interface Salary {
  min: number | null;
  max: number | null;
  currency: string | null;
  interval: string | null;
}

export type FetchBoard = (slug: string) => Promise<NormalizedPosting[]>;

export type AdapterRegistry = Record<Ats, FetchBoard>;
