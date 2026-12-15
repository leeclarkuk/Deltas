const DAY_MS = 86_400_000;

/** Whole days since the date; a date in the future counts as today. */
export function daysAgo(date: Date, now = new Date()): number {
  return Math.max(0, Math.floor((now.getTime() - date.getTime()) / DAY_MS));
}

/** Posted in the last week. */
export function isNew(postedAt: Date, now = new Date()): boolean {
  return daysAgo(postedAt, now) < 7;
}

/** "Today", "3 days ago", "2 weeks ago", "4 months ago", "2 years ago". */
export function formatAge(postedAt: Date, now = new Date()): string {
  const days = daysAgo(postedAt, now);
  const ago = (n: number, unit: string) => `${n} ${unit}${n === 1 ? "" : "s"} ago`;
  if (days === 0) return "Today";
  if (days < 14) return ago(days, "day");
  if (days < 60) return ago(Math.floor(days / 7), "week");
  if (days < 365) return ago(Math.floor(days / 30.44), "month");
  return ago(Math.floor(days / 365.25), "year");
}

/** "San Francisco, New York +3" */
export function summarizeLocations(locations: string[], shown = 2): string {
  const short = [...new Set(locations.map((l) => l.split(",")[0]!.trim()).filter(Boolean))];
  if (short.length <= shown + 1) return short.join(", ");
  return `${short.slice(0, shown).join(", ")} +${short.length - shown}`;
}

/** "$200K–$250K", "€90K", "$45/hr". Null when the interval cannot be read. */
export function formatSalary(
  s: { min: number | null; max: number | null; currency: string | null; interval: string | null } | null,
): string | null {
  if (!s || (s.min == null && s.max == null)) return null;
  const interval = (s.interval ?? "year").toLowerCase();
  const hourly = /hour/.test(interval);
  if (!hourly && !/year|annual|1 year/.test(interval)) return null;
  const money = (n: number) => {
    try {
      return new Intl.NumberFormat("en-US", {
        style: "currency",
        currency: s.currency ?? "USD",
        notation: hourly ? "standard" : "compact",
        minimumFractionDigits: 0,
        maximumFractionDigits: hourly ? 0 : 1,
      }).format(n);
    } catch {
      return `${n.toLocaleString("en-US")} ${s.currency ?? ""}`.trim();
    }
  };
  const range = s.min != null && s.max != null && s.min !== s.max ? `${money(s.min)}–${money(s.max)}` : money((s.min ?? s.max)!);
  return hourly ? `${range}/hr` : range;
}

export function formatDate(d: Date): string {
  return new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" }).format(d);
}

export const ATS_NAMES: Record<string, string> = {
  greenhouse: "Greenhouse",
  lever: "Lever",
  ashby: "Ashby",
  workable: "Workable",
  smartrecruiters: "SmartRecruiters",
  recruitee: "Recruitee",
};
