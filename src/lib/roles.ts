import { isRemoteLocation, regionsOf, removePlaceNames, type RegionId } from "./regions";

export interface PostingRow {
  id: number;
  companyId: number;
  company: string;
  title: string;
  locations: string[];
  remote: boolean;
  intern: boolean;
  postedAt: Date | null;
  firstSeen: Date;
  salaryMin: number | null;
  salaryMax: number | null;
  salaryCurrency: string | null;
  salaryInterval: string | null;
}

/** The same role at one company, posted in one or more places. */
export interface Role {
  key: string;
  title: string;
  company: string;
  postings: PostingRow[];
  locations: string[];
  regions: RegionId[];
  remote: boolean;
  intern: boolean;
  /** When the newest of its postings was posted. */
  postedAt: Date;
  salary: { min: number | null; max: number | null; currency: string | null; interval: string | null } | null;
}

/** Words that mean a place or a way of working in a title suffix: "Deployed Engineer - NYC", "FDE, APJ". */
const PLACE_WORDS =
  /\b(remote|hybrid|on ?site|onsite|global|worldwide|anywhere|distributed|amer|americas|na|north america|south america|east|west|central|north|south|hq|bay area|metro|area|region|based|or)\b/gi;

/**
 * True when every word of the segment is a place: a known place name, one of the
 * posting's own locations, or a word like "Remote". "Japan Commercial" is not a place.
 */
function isPlace(segment: string, locations: string[]): boolean {
  let rest = ` ${segment.toLowerCase()} `;
  for (const location of locations) {
    for (const part of location.toLowerCase().split(/[,()/|;]+/)) {
      const p = part.trim();
      // Whole words only: the location part "NY" must not eat the "ny" of "NYC".
      if (p.length > 1) rest = rest.replace(new RegExp(`(?<![\\p{L}\\p{N}])${escapeRegExp(p)}(?![\\p{L}\\p{N}])`, "gu"), " ");
    }
  }
  rest = removePlaceNames(rest).replace(PLACE_WORDS, " ");
  return !/\p{L}/u.test(rest);
}

/**
 * The title without trailing place names, so the same role in several cities groups together.
 * "Deployed Engineer (Atlanta)" -> "Deployed Engineer"; "Forward Deployed Engineer, APJ" -> "Forward Deployed Engineer".
 * Removes the shortest trailing segment while it is a place, and never the whole title.
 */
export function roleTitle(title: string, locations: string[] = []): string {
  let t = title.replace(/\s+/g, " ").trim();
  for (;;) {
    const m = t.match(/^(.+)(\s*\([^()]*\)|\s+[-–—|]\s+[^-–—|(),]+|,\s*[^,()]+)$/);
    if (!m || !isPlace(m[2]!.replace(/^\s*[-–—|,]\s*/, ""), locations)) return t;
    t = m[1]!.trim().replace(/[,\s]+$/, "");
  }
}

/** When a posting went up: the board's own date, or when we first saw it if the board gives none. */
export function postedOn(p: Pick<PostingRow, "postedAt" | "firstSeen">): Date {
  return p.postedAt ?? p.firstSeen;
}

export function groupRoles(rows: PostingRow[]): Role[] {
  const groups = new Map<string, PostingRow[]>();
  for (const row of rows) {
    const key = `${row.companyId}:${roleTitle(row.title, row.locations).toLowerCase()}`;
    const list = groups.get(key);
    if (list) list.push(row);
    else groups.set(key, [row]);
  }

  const roles = [...groups].map(([key, postings]): Role => {
    postings.sort((a, b) => postedOn(b).getTime() - postedOn(a).getTime() || a.id - b.id);
    const newest = postings[0]!;
    const locations = [...new Set(postings.flatMap((p) => p.locations))];
    const salaries = postings.filter((p) => p.salaryMin != null || p.salaryMax != null);
    const currencies = new Set(salaries.map((p) => p.salaryCurrency));
    return {
      key,
      title: roleTitle(newest.title, newest.locations),
      company: newest.company,
      postings,
      locations,
      regions: [...new Set(locations.flatMap(regionsOf))],
      remote: postings.some((p) => p.remote) || locations.some(isRemoteLocation),
      intern: postings.some((p) => p.intern),
      postedAt: postedOn(newest),
      // A range across currencies would mean nothing; show salary only when they agree.
      salary:
        salaries.length && currencies.size === 1
          ? {
              min: min(salaries.map((p) => p.salaryMin ?? p.salaryMax)),
              max: max(salaries.map((p) => p.salaryMax ?? p.salaryMin)),
              currency: salaries[0]!.salaryCurrency,
              interval: salaries[0]!.salaryInterval,
            }
          : null,
    };
  });

  return roles.sort(
    (a, b) => b.postedAt.getTime() - a.postedAt.getTime() || a.company.localeCompare(b.company) || a.title.localeCompare(b.title),
  );
}

const nums = (xs: (number | null)[]) => xs.filter((x): x is number => x != null);
const min = (xs: (number | null)[]) => (nums(xs).length ? Math.min(...nums(xs)) : null);
const max = (xs: (number | null)[]) => (nums(xs).length ? Math.max(...nums(xs)) : null);

function escapeRegExp(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}
