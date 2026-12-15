import { and, eq, isNull, or, type SQL } from "drizzle-orm";
import type { Db } from "@/db/client";
import { boards, companies, postings } from "@/db/schema";
import { groupRoles, roleTitle, type PostingRow, type Role } from "./roles";

/** Listed: open, and either the classifier or a reviewer said "match". */
const listed: SQL = or(
  eq(postings.reviewVerdict, "match"),
  and(isNull(postings.reviewVerdict), eq(postings.matchVerdict, "match")),
)!;

const rowColumns = {
  id: postings.id,
  companyId: companies.id,
  company: companies.name,
  title: postings.title,
  locations: postings.locations,
  remote: postings.remote,
  intern: postings.intern,
  postedAt: postings.postedAt,
  firstSeen: postings.firstSeen,
  salaryMin: postings.salaryMin,
  salaryMax: postings.salaryMax,
  salaryCurrency: postings.salaryCurrency,
  salaryInterval: postings.salaryInterval,
};

export async function listRoles(db: Db): Promise<Role[]> {
  const rows: PostingRow[] = await db
    .select(rowColumns)
    .from(postings)
    .innerJoin(boards, eq(postings.boardId, boards.id))
    .innerJoin(companies, eq(boards.companyId, companies.id))
    .where(and(isNull(postings.closedAt), listed));
  return groupRoles(rows);
}

export async function getJob(db: Db, id: number) {
  const [job] = await db
    .select({
      ...rowColumns,
      ats: boards.ats,
      workplaceType: postings.workplaceType,
      department: postings.department,
      descriptionHtml: postings.descriptionHtml,
      postingUrl: postings.postingUrl,
      applyUrl: postings.applyUrl,
      closedAt: postings.closedAt,
      boardId: postings.boardId,
    })
    .from(postings)
    .innerJoin(boards, eq(postings.boardId, boards.id))
    .innerJoin(companies, eq(boards.companyId, companies.id))
    .where(and(eq(postings.id, id), listed));
  if (!job) return null;

  // The same role elsewhere: other open postings at this company with the same role title.
  const title = roleTitle(job.title, job.locations).toLowerCase();
  const siblings = (
    await db
      .select(rowColumns)
      .from(postings)
      .innerJoin(boards, eq(postings.boardId, boards.id))
      .innerJoin(companies, eq(boards.companyId, companies.id))
      .where(and(eq(companies.id, job.companyId), isNull(postings.closedAt), listed))
  ).filter((p) => p.id !== job.id && roleTitle(p.title, p.locations).toLowerCase() === title);

  return { job, siblings };
}
