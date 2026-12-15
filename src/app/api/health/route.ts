import { getDb } from "@/db/client";
import { getHealth } from "@/ops/health";

export const dynamic = "force-dynamic";

/** For uptime monitors: 200 when healthy, 503 with the problems listed when not. */
export async function GET(): Promise<Response> {
  const health = await getHealth(await getDb());
  return Response.json(health, {
    status: health.ok ? 200 : 503,
    headers: { "cache-control": "no-store" },
  });
}
