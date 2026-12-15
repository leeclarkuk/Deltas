import { extractBoards, type BoardRef } from "./ats-url";

export const DEFAULT_XAI_MODEL = "grok-4.20-non-reasoning";
const ENDPOINT = "https://api.x.ai/v1/responses";

/** One search per name the role goes by. */
export const SEARCH_TITLES = [
  "Forward Deployed Engineer",
  "Forward Deployed Software Engineer",
  "Deployed Engineer",
  "Applied AI Engineer",
  "AI Deployment Engineer",
  "Deployment Strategist",
  "Forward Deployed Product Manager",
];

const BOARD_HOSTS = [
  "job-boards.greenhouse.io",
  "boards.greenhouse.io",
  "jobs.lever.co",
  "jobs.ashbyhq.com",
  "apply.workable.com",
  "jobs.smartrecruiters.com",
  "recruitee.com",
];

export interface XaiOptions {
  apiKey: string;
  model?: string;
  fetchImpl?: typeof fetch;
  timeoutMs?: number;
}

export function searchPrompt(title: string): string {
  return (
    `Search the web for open job postings titled "${title}" or close variants. ` +
    `Only include postings hosted on these job boards: ${BOARD_HOSTS.join(", ")}. ` +
    `List as many different companies as you can find, one posting URL per line, and nothing else.`
  );
}

/**
 * Runs one web search through xAI and returns the job boards linked anywhere in the
 * response (answer text and citations alike), so the exact response shape does not matter.
 */
export async function searchBoardsWithXai(title: string, opts: XaiOptions): Promise<BoardRef[]> {
  const { apiKey, model = DEFAULT_XAI_MODEL, fetchImpl = fetch, timeoutMs = 120_000 } = opts;
  const res = await fetchImpl(ENDPOINT, {
    method: "POST",
    headers: { authorization: `Bearer ${apiKey}`, "content-type": "application/json" },
    body: JSON.stringify({
      model,
      input: [{ role: "user", content: searchPrompt(title) }],
      tools: [{ type: "web_search" }],
    }),
    signal: AbortSignal.timeout(timeoutMs),
  });
  const body = await res.text();
  if (!res.ok) throw new Error(`xAI search failed: HTTP ${res.status} ${body.slice(0, 300)}`);
  return extractBoards(body);
}
