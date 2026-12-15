// Placeholder list. The real site (grouping, filters, design) is Phase 4.
import { and, desc, eq, isNull, or } from "drizzle-orm";
import { getDb } from "@/db/client";
import { boards, companies, postings } from "@/db/schema";

export const revalidate = 300;

export default async function Home() {
  const db = await getDb();
  const rows = await db
    .select({
      id: postings.id,
      title: postings.title,
      company: companies.name,
      locations: postings.locations,
      url: postings.postingUrl,
    })
    .from(postings)
    .innerJoin(boards, eq(postings.boardId, boards.id))
    .innerJoin(companies, eq(boards.companyId, companies.id))
    .where(
      and(
        isNull(postings.closedAt),
        // A reviewer's verdict overrides the classifier.
        or(
          eq(postings.reviewVerdict, "match"),
          and(isNull(postings.reviewVerdict), eq(postings.matchVerdict, "match")),
        ),
      ),
    )
    .orderBy(desc(postings.firstSeen), desc(postings.postedAt));

  return (
    <main>
      <h1>Deltas</h1>
      <p>{rows.length} forward deployed engineering roles</p>
      <ul>
        {rows.map((r) => (
          <li key={r.id}>
            <a href={r.url}>{r.title}</a> — {r.company}
            {r.locations.length ? `, ${r.locations.join(" / ")}` : ""}
          </li>
        ))}
      </ul>
    </main>
  );
}
