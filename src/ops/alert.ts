import type { DiscoverySummary } from "@/discovery/discover";
import type { IngestSummary } from "@/ingest/ingest";

export interface AlertOptions {
  /** Slack or Discord incoming-webhook URL. Default: ALERT_WEBHOOK_URL. No URL, no alert. */
  webhookUrl?: string;
  fetchImpl?: typeof fetch;
}

/**
 * Posts a plain-text message. The body carries both `text` (Slack) and `content` (Discord).
 * Never throws: a broken alert must not fail the run it reports on.
 */
export async function sendAlert(message: string, opts: AlertOptions = {}): Promise<boolean> {
  const url = opts.webhookUrl ?? process.env.ALERT_WEBHOOK_URL;
  if (!url) return false;
  try {
    const res = await (opts.fetchImpl ?? fetch)(url, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ text: message, content: message.slice(0, 2000) }),
      signal: AbortSignal.timeout(10_000),
    });
    if (!res.ok) console.error(`[alert] webhook answered HTTP ${res.status}`);
    return res.ok;
  } catch (err) {
    console.error(`[alert] ${err instanceof Error ? err.message : String(err)}`);
    return false;
  }
}

/** Only boards that started failing in this run, so each failure alerts once. */
export function ingestAlert(summary: IngestSummary): string | null {
  const failing = summary.results.filter((r) => r.becameFailing);
  if (!failing.length) return null;
  const lines = failing.map((r) => `• ${r.ats}:${r.slug} — ${r.error ?? "unknown error"}`);
  return [
    `Deltas: ${failing.length} ${failing.length === 1 ? "board is" : "boards are"} now failing.`,
    ...lines,
    "Weekly discovery checks whether they moved to another ATS. See `npm run review`.",
  ].join("\n");
}

export function discoveryAlert(summary: DiscoverySummary, reviewQueue: number): string {
  const list = (items: { ats: string; slug: string; companyName?: string | null }[]) =>
    items.slice(0, 15).map((r) => `• ${r.companyName ?? r.slug} (${r.ats}:${r.slug})`);
  return [
    `Deltas weekly discovery: verified ${summary.verified} of ${summary.candidates} candidates.`,
    `Added ${summary.added.length} boards${summary.added.length ? ":" : "."}`,
    ...list(summary.added),
    ...(summary.moves.length ? [`Moved: ${summary.moves.map((m) => `${m.source.replace("ats-move:", "")} → ${m.ats}:${m.slug}`).join(", ")}`] : []),
    `Waiting for review: ${reviewQueue}.`,
    `Failing boards: ${summary.failingBoards.length}${summary.failingBoards.length ? ` (${summary.failingBoards.map((b) => `${b.ats}:${b.slug}`).join(", ")})` : ""}.`,
    ...(summary.skippedForTime ? [`Not reached this run: ${summary.skippedForTime} (next week).`] : []),
    ...(summary.sourceErrors.length ? [`Source errors: ${summary.sourceErrors.join("; ")}`] : []),
  ].join("\n");
}
