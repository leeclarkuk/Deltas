import { adapters } from "@/ats";
import { getDb } from "@/db/client";
import { runDiscovery } from "@/discovery/discover";
import { DEFAULT_XAI_MODEL } from "@/discovery/xai";
import names from "../../../../../data/discovery/company-names.json";

export const dynamic = "force-dynamic";
export const maxDuration = 300;

export async function GET(request: Request): Promise<Response> {
  const secret = process.env.CRON_SECRET;
  if (!secret && process.env.NODE_ENV === "production") {
    return Response.json({ error: "CRON_SECRET is not set" }, { status: 500 });
  }
  if (secret && request.headers.get("authorization") !== `Bearer ${secret}`) {
    return Response.json({ error: "unauthorized" }, { status: 401 });
  }

  const apiKey = process.env.XAI_API_KEY;
  const summary = await runDiscovery({
    db: await getDb(),
    adapters,
    names,
    xai: apiKey ? { apiKey, model: process.env.XAI_SEARCH_MODEL || DEFAULT_XAI_MODEL } : undefined,
    timeBudgetMs: 240_000,
  });
  const brief = (r: { ats: string; slug: string; detail: string }) => `${r.ats}:${r.slug} ${r.detail}`;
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
