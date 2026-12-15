# Deltas

A job board that lists forward deployed engineering roles and nothing else.

## How it works

- `boards` in Postgres lists company job boards on Greenhouse, Lever and Ashby. `data/seed-companies.json` is the starting list.
- An hourly Vercel Cron job (`/api/cron/ingest`) fetches each board's public API, oldest first, within a 4-minute budget.
- `src/match/classify.ts` sorts each posting into one of three groups:
  - `match`: listed on the site
  - `maybe`: held for review
  - `reject`: not stored
- A posting missing from 2 successful fetches in a row is closed. If it comes back, it reopens.
- A board that fails 3 fetches in a row is marked `failing`. Its postings stay as they were.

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
2. Set `CRON_SECRET`.
3. `vercel-build` runs the migrations before `next build`.
4. Seed the database once by running `DATABASE_URL=... npm run db:seed`.

## Checks

```sh
npm test
npm run typecheck
npm run lint
npm run build
npm run eval:match   # classifier vs test/fixtures/labelled-titles.jsonl
```
