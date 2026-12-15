import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { getDb } from "@/db/client";
import { ATS_NAMES, formatDate, formatSalary } from "@/lib/format";
import { getJob } from "@/lib/jobs";
import { roleTitle } from "@/lib/roles";
import { sanitizeDescription } from "@/lib/sanitize";

export const dynamic = "force-dynamic";

type Props = { params: Promise<{ id: string }> };

async function load(params: Props["params"]) {
  const id = Number((await params).id);
  if (!Number.isSafeInteger(id) || id <= 0) return null;
  return getJob(await getDb(), id);
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const found = await load(params);
  if (!found) return { title: "Role not found" };
  const { job } = found;
  return { title: `${roleTitle(job.title, job.locations)} at ${job.company}` };
}

export default async function JobPage({ params }: Props) {
  const found = await load(params);
  if (!found) notFound();
  const { job, siblings } = found;
  const salary = formatSalary({
    min: job.salaryMin,
    max: job.salaryMax,
    currency: job.salaryCurrency,
    interval: job.salaryInterval,
  });
  const description = sanitizeDescription(job.descriptionHtml);

  return (
    <article className="job">
      <p className="label">
        <Link href="/">← All roles</Link>
      </p>

      <header className="job-header">
        <p className="label dim">{job.company}</p>
        <h1>{job.title}</h1>
        {job.closedAt && <p className="closed">This role is no longer listed on {job.company}’s job board.</p>}
      </header>

      <dl className="facts">
        {job.locations.length > 0 && (
          <>
            <dt>Location</dt>
            <dd>{job.locations.join(" · ")}</dd>
          </>
        )}
        {(job.workplaceType || job.remote) && (
          <>
            <dt>Workplace</dt>
            <dd className="capitalize">{job.workplaceType ?? "Remote"}</dd>
          </>
        )}
        {salary && (
          <>
            <dt>Salary</dt>
            <dd>{salary}</dd>
          </>
        )}
        {job.intern && (
          <>
            <dt>Type</dt>
            <dd>Internship</dd>
          </>
        )}
        <dt>Posted</dt>
        <dd>{formatDate(job.postedAt ?? job.firstSeen)}</dd>
      </dl>

      {!job.closedAt && (
        <p>
          <a className="apply" href={job.applyUrl} target="_blank" rel="noopener noreferrer nofollow">
            Apply on {ATS_NAMES[job.ats] ?? "the company’s job board"} →
          </a>
        </p>
      )}

      {siblings.length > 0 && (
        <section className="siblings">
          <h2 className="label dim">Also posted in</h2>
          <ul className="text-links">
            {siblings.map((s) => (
              <li key={s.id}>
                <Link href={`/jobs/${s.id}`}>{s.locations.join(", ") || s.title}</Link>
              </li>
            ))}
          </ul>
        </section>
      )}

      {description ? (
        <div className="description" dangerouslySetInnerHTML={{ __html: description }} />
      ) : (
        <p className="dim">
          The full description is on <a href={job.postingUrl}>{job.company}’s job board</a>.
        </p>
      )}
    </article>
  );
}
