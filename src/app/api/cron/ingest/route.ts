import { adapters } from "@/ats";
import { getDb } from "@/db/client";
import { ingestBoards } from "@/ingest/ingest";
import { ingestAlert, sendAlert } from "@/ops/alert";
import { rejectUnauthorizedCron } from "@/ops/cron";
import { recordRun } from "@/ops/runs";

export const dynamic = "force-dynamic";
// Vercel function limit. The ingest stops starting new boards well before it.
export const maxDuration = 300;

export async function GET(request: Request): Promise<Response> {
  const denied = rejectUnauthorizedCron(request);
  if (denied) return denied;

  const db = await getDb();
  const summary = await recordRun(
    db,
    "ingest",
    () => ingestBoards({ db, adapters, timeBudgetMs: 240_000 }),
    ({ results, ...counts }) => ({ ...counts, failures: results.filter((r) => !r.ok).map(({ ats, slug, error }) => ({ ats, slug, error })) }),
  );
  const alert = ingestAlert(summary);
  if (alert) await sendAlert(alert);

  const failures = summary.results.filter((r) => !r.ok).map(({ ats, slug, error }) => ({ ats, slug, error }));
  console.log(
    `[ingest] boards=${summary.boards} ok=${summary.ok} failed=${summary.failed} ` +
      `opened=${summary.opened} closed=${summary.closed} skippedForTime=${summary.skippedForTime}`,
  );
  return Response.json({ ...summary, results: undefined, failures });
}
