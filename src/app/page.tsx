import Link from "next/link";
import { getDb } from "@/db/client";
import { daysAgo, formatAge, formatSalary, isNew, summarizeLocations } from "@/lib/format";
import { listRoles } from "@/lib/jobs";
import { isRegionId, REGIONS } from "@/lib/regions";
import type { Role } from "@/lib/roles";

export const dynamic = "force-dynamic";

type Where = "all" | "remote" | (typeof REGIONS)[number]["id"];
type Kind = "all" | "full-time" | "internships";
type Posted = "any" | "14d" | "30d";

const POSTED_DAYS: Record<Exclude<Posted, "any">, number> = { "14d": 14, "30d": 30 };

interface Filters {
  where: Where;
  kind: Kind;
  posted: Posted;
}

function parseFilters(params: Record<string, string | string[] | undefined>): Filters {
  const where = typeof params.where === "string" ? params.where : "all";
  const kind = typeof params.type === "string" ? params.type : "all";
  const posted = typeof params.posted === "string" ? params.posted : "any";
  return {
    where: where === "remote" || isRegionId(where) ? where : "all",
    kind: kind === "full-time" || kind === "internships" ? kind : "all",
    posted: posted === "14d" || posted === "30d" ? posted : "any",
  };
}

function href(f: Filters): string {
  const q = new URLSearchParams();
  if (f.where !== "all") q.set("where", f.where);
  if (f.kind !== "all") q.set("type", f.kind);
  if (f.posted !== "any") q.set("posted", f.posted);
  const s = q.toString();
  return s ? `/?${s}` : "/";
}

function matches(role: Role, f: Filters, now: Date): boolean {
  if (f.where === "remote" && !role.remote) return false;
  if (f.where !== "all" && f.where !== "remote" && !role.regions.includes(f.where)) return false;
  if (f.kind === "internships" && !role.intern) return false;
  if (f.kind === "full-time" && role.intern) return false;
  if (f.posted !== "any" && daysAgo(role.postedAt, now) >= POSTED_DAYS[f.posted]) return false;
  return true;
}

export default async function Home({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const filters = parseFilters(await searchParams);
  const all = await listRoles(await getDb());
  const now = new Date();
  const roles = all.filter((r) => matches(r, filters, now));
  const companies = new Set(roles.map((r) => r.company)).size;

  const whereOptions: { id: Where; label: string }[] = [
    { id: "all", label: "Anywhere" },
    { id: "remote", label: "Remote" },
    ...REGIONS.map((r) => ({ id: r.id, label: r.label })),
  ];
  const kindOptions: { id: Kind; label: string }[] = [
    { id: "all", label: "All" },
    { id: "full-time", label: "Full-time" },
    { id: "internships", label: "Internships" },
  ];
  const postedOptions: { id: Posted; label: string }[] = [
    { id: "any", label: "Any time" },
    { id: "14d", label: "Last 2 weeks" },
    { id: "30d", label: "Last 30 days" },
  ];

  return (
    <>
      <section className="intro">
        <h1>Forward deployed engineering roles, and nothing else.</h1>
        <p className="dim">
          {roles.length} {roles.length === 1 ? "role" : "roles"} at {companies} {companies === 1 ? "company" : "companies"}
        </p>
      </section>

      <nav className="filters" aria-label="Filter roles">
        <FilterRow label="Where" options={whereOptions} active={filters.where} to={(where) => href({ ...filters, where })} />
        <FilterRow label="Type" options={kindOptions} active={filters.kind} to={(kind) => href({ ...filters, kind })} />
        <FilterRow label="Posted" options={postedOptions} active={filters.posted} to={(posted) => href({ ...filters, posted })} />
      </nav>

      {roles.length ? (
        <ol className="roles">
          {roles.map((role) => (
            <RoleItem key={role.key} role={role} now={now} />
          ))}
        </ol>
      ) : (
        <p className="empty">
          No roles match. <Link href="/">Show all roles</Link>
        </p>
      )}
    </>
  );
}

function FilterRow<T extends string>({
  label,
  options,
  active,
  to,
}: {
  label: string;
  options: { id: T; label: string }[];
  active: T;
  to: (id: T) => string;
}) {
  return (
    <div className="filter-row">
      <span className="label dim">{label}</span>
      <ul className="text-links">
        {options.map((o) => (
          <li key={o.id}>
            <Link href={to(o.id)} aria-current={o.id === active ? "true" : undefined} scroll={false}>
              {o.label}
            </Link>
          </li>
        ))}
      </ul>
    </div>
  );
}

function RoleItem({ role, now }: { role: Role; now: Date }) {
  const salary = formatSalary(role.salary);
  const places = summarizeLocations(role.locations);
  return (
    <li className="role">
      <Link href={`/jobs/${role.postings[0]!.id}`} className="role-link">
        <span className="role-title">{role.title}</span>
        <span className="meta">
          <span>{role.company}</span>
          {places && <span>{places}</span>}
          {role.remote && <span>Remote</span>}
          {role.intern && <span>Internship</span>}
          {salary && <span>{salary}</span>}
          <time dateTime={role.postedAt.toISOString()}>{formatAge(role.postedAt, now)}</time>
          {isNew(role.postedAt, now) && <span className="new">New</span>}
        </span>
      </Link>
    </li>
  );
}
