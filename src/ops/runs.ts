import { eq } from "drizzle-orm";
import type { Db } from "@/db/client";
import { runs } from "@/db/schema";

export type RunKind = "ingest" | "discover";

/**
 * Records a run around `fn`. The row exists from the start, so a run that dies
 * (a Vercel timeout, say) shows up as started but never finished.
 */
export async function recordRun<T>(
  db: Db,
  kind: RunKind,
  fn: () => Promise<T>,
  summarize: (result: T) => unknown = (r) => r,
): Promise<T> {
  const [run] = await db.insert(runs).values({ kind, startedAt: new Date() }).returning({ id: runs.id });
  try {
    const result = await fn();
    await db
      .update(runs)
      .set({ finishedAt: new Date(), ok: true, summary: summarize(result) })
      .where(eq(runs.id, run!.id));
    return result;
  } catch (err) {
    await db
      .update(runs)
      .set({ finishedAt: new Date(), ok: false, error: err instanceof Error ? err.message.slice(0, 1000) : String(err) })
      .where(eq(runs.id, run!.id));
    throw err;
  }
}
