const USER_AGENT = "deltas-jobboard/2.0";
const DEFAULT_TIMEOUT_MS = 10_000;

/** The board does not exist on this ATS (HTTP 404). Not retried. */
export class BoardNotFoundError extends Error {
  constructor(url: string) {
    super(`Board not found: ${url}`);
    this.name = "BoardNotFoundError";
  }
}

export interface FetchJsonOptions {
  timeoutMs?: number;
  retries?: number;
  fetchImpl?: typeof fetch;
  /** For tests. */
  sleep?: (ms: number) => Promise<void>;
}

/** Rate limits (429) get their own, longer retry budget. */
const RATE_LIMIT_RETRIES = 3;
const MAX_RATE_LIMIT_WAIT_MS = 30_000;

class FinalHttpError extends Error {}

/**
 * GET JSON with a timeout. Network errors and 5xx are retried `retries` times;
 * 429 is retried up to 3 times, waiting for Retry-After when the server sends it.
 */
export async function fetchJson(url: string, opts: FetchJsonOptions = {}): Promise<unknown> {
  const { timeoutMs = DEFAULT_TIMEOUT_MS, retries = 1, fetchImpl = fetch, sleep = defaultSleep } = opts;
  let failures = 0;
  let rateLimited = 0;
  for (;;) {
    let waitMs: number;
    try {
      const res = await fetchImpl(url, {
        headers: { accept: "application/json", "user-agent": USER_AGENT },
        signal: AbortSignal.timeout(timeoutMs),
      });
      if (res.status === 404) throw new BoardNotFoundError(url);
      if (res.ok) return await res.json();
      const error = new FinalHttpError(`HTTP ${res.status} from ${url}`);
      if (res.status === 429) {
        if (++rateLimited > RATE_LIMIT_RETRIES) throw error;
        // Never less than the backoff: some servers send "Retry-After: 0" while still limiting.
        waitMs = Math.max(retryAfterMs(res.headers.get("retry-after")) ?? 0, 2_000 * 2 ** (rateLimited - 1));
      } else if (res.status >= 500) {
        if (++failures > retries) throw error;
        waitMs = 500 * failures;
      } else {
        throw error;
      }
    } catch (err) {
      if (err instanceof BoardNotFoundError || err instanceof FinalHttpError) throw err;
      // Network error or timeout.
      if (++failures > retries) throw err;
      waitMs = 500 * failures;
    }
    await sleep(Math.min(waitMs, MAX_RATE_LIMIT_WAIT_MS));
  }
}

/** Retry-After is either seconds or an HTTP date. */
export function retryAfterMs(header: string | null, now = Date.now()): number | null {
  if (!header) return null;
  const seconds = Number(header);
  if (Number.isFinite(seconds)) return Math.max(0, seconds * 1000);
  const date = Date.parse(header);
  return Number.isNaN(date) ? null : Math.max(0, date - now);
}

const defaultSleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));
