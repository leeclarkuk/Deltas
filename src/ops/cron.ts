/**
 * Vercel sends `Authorization: Bearer $CRON_SECRET` on cron requests.
 * Returns a response to send back when the request is not allowed, else null.
 */
export function rejectUnauthorizedCron(request: Request): Response | null {
  const secret = process.env.CRON_SECRET;
  if (!secret) {
    return process.env.NODE_ENV === "production"
      ? Response.json({ error: "CRON_SECRET is not set" }, { status: 500 })
      : null;
  }
  return request.headers.get("authorization") === `Bearer ${secret}`
    ? null
    : Response.json({ error: "unauthorized" }, { status: 401 });
}
