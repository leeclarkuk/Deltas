const NEW_FOR_MS = 7 * 86_400_000;

export function isNew(firstSeen: Date, now = new Date()): boolean {
  return now.getTime() - firstSeen.getTime() < NEW_FOR_MS;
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
