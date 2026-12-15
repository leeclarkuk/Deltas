import { fetchAshby } from "./ashby";
import { fetchGreenhouse } from "./greenhouse";
import { fetchLever } from "./lever";
import type { AdapterRegistry } from "./types";

export const adapters: AdapterRegistry = {
  greenhouse: (slug) => fetchGreenhouse(slug),
  lever: (slug) => fetchLever(slug),
  ashby: (slug) => fetchAshby(slug),
};

export { BoardNotFoundError } from "./http";
export type { AdapterRegistry, FetchBoard, NormalizedPosting } from "./types";
