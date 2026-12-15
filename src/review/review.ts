import { and, desc, eq, isNull, sql } from "drizzle-orm";
import type { Db } from "@/db/client";
import { atsEnum, boards, candidates, companies, postings, rejectedBoards, type Ats } from "@/db/schema";
import { addBoard } from "@/discovery/verify";

const sameBoard = (table: typeof boards | typeof rejectedBoards | typeof candidates, ats: Ats, slug: string) =>
  and(eq(table.ats, ats), eq(sql`lower(${table.slug})`, slug.toLowerCase()));

/** What needs a decision: boards discovery could not settle, and postings classified "maybe". */
export async function reviewQueue(db: Db) {
  const boardsToReview = await db
    .select()
    .from(candidates)
    .where(eq(candidates.outcome, "review"))
    .orderBy(desc(candidates.verifiedAt));
  const postingsToReview = await db
    .select({
      id: postings.id,
      title: postings.title,
      company: companies.name,
      reasons: postings.matchReasons,
      url: postings.postingUrl,
    })
    .from(postings)
    .innerJoin(boards, eq(postings.boardId, boards.id))
    .innerJoin(companies, eq(boards.companyId, companies.id))
    .where(and(eq(postings.matchVerdict, "maybe"), isNull(postings.reviewVerdict), isNull(postings.closedAt)))
    .orderBy(companies.name, postings.title);
  const failing = await db
    .select({ ats: boards.ats, slug: boards.slug, company: companies.name, lastError: boards.lastError })
    .from(boards)
    .innerJoin(companies, eq(boards.companyId, companies.id))
    .where(eq(boards.status, "failing"));
  return { boards: boardsToReview, postings: postingsToReview, failing };
}

export async function approveBoard(db: Db, ats: Ats, slug: string, companyName?: string): Promise<number> {
  const [candidate] = await db.select().from(candidates).where(sameBoard(candidates, ats, slug));
  const boardId = await addBoard(db, { ats, slug, source: "review", companyName: companyName ?? candidate?.companyName });
  await db.delete(rejectedBoards).where(sameBoard(rejectedBoards, ats, slug));
  await db.update(boards).set({ status: "active", lastError: null }).where(eq(boards.id, boardId));
  if (candidate) await db.update(candidates).set({ outcome: "approved" }).where(eq(candidates.id, candidate.id));
  return boardId;
}

/** Later discovery runs skip the board. If it is already a board, it stops being fetched. */
export async function rejectBoard(db: Db, ats: Ats, slug: string, reason: string): Promise<void> {
  if (!reason.trim()) throw new Error("A reason is required");
  await db.execute(sql`
    insert into ${rejectedBoards} (ats, slug, reason) values (${ats}::ats, ${slug}, ${reason})
    on conflict (ats, lower(slug)) do update set reason = excluded.reason`);
  await db.update(candidates).set({ outcome: "rejected", detail: reason }).where(sameBoard(candidates, ats, slug));
  await db.update(boards).set({ status: "disabled", lastError: `rejected: ${reason}` }).where(sameBoard(boards, ats, slug));
}

/** Lets discovery consider the board again. */
export async function unrejectBoard(db: Db, ats: Ats, slug: string): Promise<boolean> {
  const removed = await db.delete(rejectedBoards).where(sameBoard(rejectedBoards, ats, slug)).returning();
  await db.update(candidates).set({ outcome: null, verifiedAt: null }).where(sameBoard(candidates, ats, slug));
  return removed.length > 0;
}

export async function listRejectedBoards(db: Db) {
  return db.select().from(rejectedBoards).orderBy(rejectedBoards.ats, rejectedBoards.slug);
}

/** Overrides the classifier for one posting. The decision survives re-ingests. */
export async function reviewPosting(db: Db, id: number, verdict: "match" | "reject", note: string | null) {
  const rows = await db
    .update(postings)
    .set({ reviewVerdict: verdict, reviewNote: note, reviewedAt: new Date() })
    .where(eq(postings.id, id))
    .returning({ id: postings.id, title: postings.title });
  if (!rows.length) throw new Error(`No posting ${id}`);
  return rows[0]!;
}

export function parseBoardRef(ref: string): { ats: Ats; slug: string } {
  const [ats, slug] = ref.split(":");
  if (!ats || !slug || !(atsEnum.enumValues as readonly string[]).includes(ats)) {
    throw new Error(`Expected ats:slug, e.g. ashby:openai (got "${ref}")`);
  }
  return { ats: ats as Ats, slug };
}
