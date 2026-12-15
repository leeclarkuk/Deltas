# Deltas

A job board that lists forward deployed engineering roles and nothing else.

## How it works

- `boards` in Postgres lists company job boards on Greenhouse, Lever, Ashby, Workable, SmartRecruiters and Recruitee. `data/seed-companies.json` is the starting list.
- An hourly Vercel Cron job (`/api/cron/ingest`) fetches each board's public API, oldest first, within a 4-minute budget.
- `src/match/classify.ts` sorts each posting into one of three groups:
  - `match`: listed on the site
  - `maybe`: held for review
  - `reject`: not stored
- A posting missing from 2 successful fetches in a row is closed. If it comes back, it reopens.
- A board that fails 3 fetches in a row is marked `failing`. Its postings stay as they were.

## Find more companies

`npm run discover` collects candidate boards from three sources and checks each board's public API. A board with at least one matching role is added. A board with only `maybe` postings is held for review.

1. **Moved boards:** for each failing board, it tries the same slug on the other five ATS platforms. If it finds the company there, it disables the old board.
2. **Web search:** when `XAI_API_KEY` is set, it runs an xAI web search for each name the role goes by. Set `XAI_SEARCH_MODEL` to use a model other than `grok-4.20-non-reasoning`.
3. **Company names:** it tries the names in `data/discovery/company-names.json` as slugs on every platform.

Boards that have already been checked are skipped for 30 days. Rejected boards are always skipped.

A weekly Vercel Cron job (`/api/cron/discover`, Mondays) runs the same thing within a 4-minute budget.

## Review

```sh
npm run review                                   # boards and postings to decide, failing boards
npm run review -- add-board ashby:acme "Acme"    # add a board
npm run review -- reject-board ashby:acme "why"  # discovery never considers it again
npm run review -- unreject-board ashby:acme      # consider it again
npm run review -- approve 123 "note"             # list a maybe posting
npm run review -- reject 123 "why"               # hide a posting
```

A reviewer's decision on a posting overrides the classifier and survives re-ingests.

## Run it locally

Requires Node 22.18 or newer. Without `DATABASE_URL`, an embedded PGlite database in `.data/` is used.

```sh
npm install
npm run db:migrate
npm run db:seed
npm run ingest            # or: npm run ingest -- ashby:openai lever:palantir
npm run dev
```

## Deploy (Vercel)

1. Add Neon Postgres from the Vercel Marketplace. This sets `DATABASE_URL`; use the pooled URL.
2. Set `CRON_SECRET`, and optionally `ALERT_WEBHOOK_URL` and `XAI_API_KEY`.
3. `vercel-build` runs the migrations before `next build`.
4. Seed the database once by running `DATABASE_URL=... npm run db:seed`.

## Operations

- **Health:** `GET /api/health` returns 200 when healthy. It returns 503, with the problems listed, when no ingest has finished in 3 hours, the last ingest failed, or more than 20% of boards are failing. Point an uptime monitor at it.
- **Run history:** every ingest and discovery run is recorded in the `runs` table, with its counts and any error.
- **Alerts:** set `ALERT_WEBHOOK_URL` to a Slack or Discord incoming webhook to get two kinds of message:
  - a message when a board starts failing, sent once for each board
  - the weekly discovery summary: boards added, boards that moved, the size of the review queue, and failing boards
- **CI:** `.github/workflows/ci.yml` runs typecheck, lint, tests, the match evaluation and the build on every push and pull request.

## Checks

```sh
npm test
npm run typecheck
npm run lint
npm run build
npm run eval:match   # classifier vs test/fixtures/labelled-titles.jsonl
```
