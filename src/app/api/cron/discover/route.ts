import { adapters } from "@/ats";
import { getDb } from "@/db/client";
import { runDiscovery } from "@/discovery/discover";
import { DEFAULT_XAI_MODEL } from "@/discovery/xai";
import { discoveryAlert, sendAlert } from "@/ops/alert";
import { rejectUnauthorizedCron } from "@/ops/cron";
import { getHealth } from "@/ops/health";
import { recordRun } from "@/ops/runs";
import names from "../../../../../data/discovery/company-names.json";

export const dynamic = "force-dynamic";
export const maxDuration = 300;

const brief = (r: { ats: string; slug: string; detail: string }) => `${r.ats}:${r.slug} ${r.detail}`;

export async function GET(request: Request): Promise<Response> {
  const denied = rejectUnauthorizedCron(request);
  if (denied) return denied;

  const db = await getDb();
  const apiKey = process.env.XAI_API_KEY;
  const summary = await recordRun(
    db,
    "discover",
    () =>
      runDiscovery({
        db,
        adapters,
        names,
        xai: apiKey ? { apiKey, model: process.env.XAI_SEARCH_MODEL || DEFAULT_XAI_MODEL } : undefined,
        timeBudgetMs: 240_000,
      }),
    (s) => ({
      ...s,
      added: s.added.map(brief),
      review: s.review.map(brief),
      moves: s.moves.map((m) => `${m.source} -> ${m.ats}:${m.slug}`),
    }),
  );

  const { reviewQueue } = await getHealth(db);
  await sendAlert(discoveryAlert(summary, reviewQueue.boards + reviewQueue.postings));

  console.log(
    `[discover] verified=${summary.verified}/${summary.candidates} added=${summary.added.length} ` +
      `review=${summary.review.length} moves=${summary.moves.length} failing=${summary.failingBoards.length}`,
  );
  return Response.json({
    ...summary,
    added: summary.added.map(brief),
    review: summary.review.map(brief),
    moves: summary.moves.map((m) => `${m.source} -> ${m.ats}:${m.slug}`),
  });
}
