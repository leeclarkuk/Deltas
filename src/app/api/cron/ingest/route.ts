import { adapters } from "@/ats";
import { getDb } from "@/db/client";
import { ingestBoards } from "@/ingest/ingest";

export const dynamic = "force-dynamic";
// Vercel function limit. The ingest stops starting new boards well before it.
export const maxDuration = 300;

export async function GET(request: Request): Promise<Response> {
  const secret = process.env.CRON_SECRET;
  if (!secret && process.env.NODE_ENV === "production") {
    return Response.json({ error: "CRON_SECRET is not set" }, { status: 500 });
  }
  if (secret && request.headers.get("authorization") !== `Bearer ${secret}`) {
    return Response.json({ error: "unauthorized" }, { status: 401 });
  }

  const summary = await ingestBoards({ db: await getDb(), adapters, timeBudgetMs: 240_000 });
  const failures = summary.results.filter((r) => !r.ok).map(({ ats, slug, error }) => ({ ats, slug, error }));
  console.log(
    `[ingest] boards=${summary.boards} ok=${summary.ok} failed=${summary.failed} ` +
      `opened=${summary.opened} closed=${summary.closed} skippedForTime=${summary.skippedForTime}`,
  );
  return Response.json({ ...summary, results: undefined, failures });
}
