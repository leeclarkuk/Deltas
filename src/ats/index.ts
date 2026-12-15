import { titleCouldMatch } from "@/match/classify";
import { fetchAshby } from "./ashby";
import { fetchGreenhouse } from "./greenhouse";
import { fetchLever } from "./lever";
import { fetchRecruitee } from "./recruitee";
import { fetchSmartRecruiters } from "./smartrecruiters";
import type { AdapterRegistry } from "./types";
import { fetchWorkable } from "./workable";

export const adapters: AdapterRegistry = {
  greenhouse: (slug) => fetchGreenhouse(slug),
  lever: (slug) => fetchLever(slug),
  ashby: (slug) => fetchAshby(slug),
  workable: (slug) => fetchWorkable(slug),
  // Descriptions cost a request each here, so fetch them only when they could change the verdict.
  smartrecruiters: (slug) => fetchSmartRecruiters(slug, { wantDetails: titleCouldMatch }),
  recruitee: (slug) => fetchRecruitee(slug),
};

export { BoardNotFoundError } from "./http";
export type { AdapterRegistry, FetchBoard, NormalizedPosting } from "./types";
