import { sql } from "drizzle-orm";
import {
  boolean,
  jsonb,
  index,
  integer,
  pgEnum,
  pgTable,
  real,
  serial,
  text,
  timestamp,
  uniqueIndex,
} from "drizzle-orm/pg-core";

export const atsEnum = pgEnum("ats", ["greenhouse", "lever", "ashby", "workable", "smartrecruiters", "recruitee"]);
export const boardStatusEnum = pgEnum("board_status", ["active", "failing", "disabled"]);
export const verdictEnum = pgEnum("match_verdict", ["match", "maybe"]);
export const reviewVerdictEnum = pgEnum("review_verdict", ["match", "reject"]);

const ts = (name: string) => timestamp(name, { withTimezone: true });

export const companies = pgTable(
  "companies",
  {
    id: serial("id").primaryKey(),
    name: text("name").notNull(),
    website: text("website"),
    createdAt: ts("created_at").notNull().defaultNow(),
  },
  (t) => [uniqueIndex("companies_name_lower_idx").on(sql`lower(${t.name})`)],
);

export const boards = pgTable(
  "boards",
  {
    id: serial("id").primaryKey(),
    companyId: integer("company_id")
      .notNull()
      .references(() => companies.id, { onDelete: "cascade" }),
    ats: atsEnum("ats").notNull(),
    slug: text("slug").notNull(),
    status: boardStatusEnum("status").notNull().default("active"),
    lastIngestedAt: ts("last_ingested_at"),
    lastOkAt: ts("last_ok_at"),
    lastError: text("last_error"),
    consecutiveFailures: integer("consecutive_failures").notNull().default(0),
    createdAt: ts("created_at").notNull().defaultNow(),
  },
  (t) => [uniqueIndex("boards_ats_slug_idx").on(t.ats, sql`lower(${t.slug})`)],
);

export const postings = pgTable(
  "postings",
  {
    id: serial("id").primaryKey(),
    boardId: integer("board_id")
      .notNull()
      .references(() => boards.id, { onDelete: "cascade" }),
    externalId: text("external_id").notNull(),
    title: text("title").notNull(),
    locations: text("locations").array().notNull().default(sql`'{}'::text[]`),
    remote: boolean("remote").notNull().default(false),
    workplaceType: text("workplace_type"),
    department: text("department"),
    descriptionHtml: text("description_html").notNull().default(""),
    postingUrl: text("posting_url").notNull(),
    applyUrl: text("apply_url").notNull(),
    postedAt: ts("posted_at"),
    salaryMin: integer("salary_min"),
    salaryMax: integer("salary_max"),
    salaryCurrency: text("salary_currency"),
    salaryInterval: text("salary_interval"),
    language: text("language"),
    matchVerdict: verdictEnum("match_verdict").notNull(),
    matchScore: real("match_score").notNull(),
    matchReasons: text("match_reasons").array().notNull().default(sql`'{}'::text[]`),
    intern: boolean("intern").notNull().default(false),
    /** A reviewer's decision. Overrides matchVerdict and survives re-ingests. */
    reviewVerdict: reviewVerdictEnum("review_verdict"),
    reviewNote: text("review_note"),
    reviewedAt: ts("reviewed_at"),
    firstSeen: ts("first_seen").notNull(),
    lastSeen: ts("last_seen").notNull(),
    missedRuns: integer("missed_runs").notNull().default(0),
    closedAt: ts("closed_at"),
  },
  (t) => [
    uniqueIndex("postings_board_external_idx").on(t.boardId, t.externalId),
    index("postings_open_idx").on(t.matchVerdict, t.closedAt),
  ],
);

export const rejectedBoards = pgTable(
  "rejected_boards",
  {
    id: serial("id").primaryKey(),
    ats: atsEnum("ats").notNull(),
    slug: text("slug").notNull(),
    reason: text("reason").notNull(),
    createdAt: ts("created_at").notNull().defaultNow(),
  },
  (t) => [uniqueIndex("rejected_ats_slug_idx").on(t.ats, sql`lower(${t.slug})`)],
);

export const candidates = pgTable(
  "candidates",
  {
    id: serial("id").primaryKey(),
    ats: atsEnum("ats").notNull(),
    slug: text("slug").notNull(),
    source: text("source").notNull(),
    foundAt: ts("found_at").notNull().defaultNow(),
    verifiedAt: ts("verified_at"),
    /** Name from the source, e.g. a company list or a search result. */
    companyName: text("company_name"),
    /** added | review | no-match | not-found | error | approved | rejected | skipped */
    outcome: text("outcome"),
    detail: text("detail"),
  },
  (t) => [uniqueIndex("candidates_ats_slug_idx").on(t.ats, sql`lower(${t.slug})`)],
);

/** One ingest or discovery run, for health checks and history. */
export const runs = pgTable(
  "runs",
  {
    id: serial("id").primaryKey(),
    kind: text("kind").notNull(),
    startedAt: ts("started_at").notNull(),
    finishedAt: ts("finished_at"),
    ok: boolean("ok"),
    summary: jsonb("summary"),
    error: text("error"),
  },
  (t) => [index("runs_kind_started_idx").on(t.kind, t.startedAt)],
);

export type Ats = (typeof atsEnum.enumValues)[number];
export type Board = typeof boards.$inferSelect;
export type Posting = typeof postings.$inferSelect;
