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
}

/** GET JSON with a timeout and one retry on network errors and 5xx/429. */
export async function fetchJson(url: string, opts: FetchJsonOptions = {}): Promise<unknown> {
  const { timeoutMs = DEFAULT_TIMEOUT_MS, retries = 1, fetchImpl = fetch } = opts;
  let lastError: unknown;
  for (let attempt = 0; attempt <= retries; attempt++) {
    try {
      const res = await fetchImpl(url, {
        headers: { accept: "application/json", "user-agent": USER_AGENT },
        signal: AbortSignal.timeout(timeoutMs),
      });
      if (res.status === 404) throw new BoardNotFoundError(url);
      if (res.ok) return await res.json();
      lastError = new Error(`HTTP ${res.status} from ${url}`);
      if (res.status < 500 && res.status !== 429) throw lastError;
    } catch (err) {
      if (err instanceof BoardNotFoundError) throw err;
      lastError = err;
      if (err instanceof Error && /^HTTP 4\d\d/.test(err.message) && !err.message.startsWith("HTTP 429")) {
        throw err;
      }
    }
    if (attempt < retries) await new Promise((r) => setTimeout(r, 500 * (attempt + 1)));
  }
  throw lastError instanceof Error ? lastError : new Error(String(lastError));
}
