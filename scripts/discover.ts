// Find new boards: npm run discover [-- --no-names] [-- --no-moves]
// The xAI search runs when XAI_API_KEY is set (model: XAI_SEARCH_MODEL, default grok-4.20-non-reasoning).
import { adapters } from "../src/ats";
import { getDb } from "../src/db/client";
import { runDiscovery } from "../src/discovery/discover";
import { DEFAULT_XAI_MODEL } from "../src/discovery/xai";
import names from "../data/discovery/company-names.json";

const args = new Set(process.argv.slice(2));
const apiKey = process.env.XAI_API_KEY;
if (!apiKey) console.log("XAI_API_KEY not set: skipping web search.");

const summary = await runDiscovery({
  db: await getDb(),
  adapters,
  names: args.has("--no-names") ? [] : names,
  checkMoves: !args.has("--no-moves"),
  xai: apiKey ? { apiKey, model: process.env.XAI_SEARCH_MODEL || DEFAULT_XAI_MODEL } : undefined,
  timeBudgetMs: 60 * 60_000,
  log: (m) => console.log(m),
});

console.log(`\nVerified ${summary.verified} of ${summary.candidates} candidates:`, summary.byOutcome);
console.log(`\nADDED (${summary.added.length})`);
for (const r of summary.added) console.log(`  ${r.ats}:${r.slug}  ${r.companyName ?? ""}  ${r.detail}`);
console.log(`\nTO REVIEW (${summary.review.length}) — see npm run review`);
for (const r of summary.review) console.log(`  ${r.ats}:${r.slug}  ${r.companyName ?? ""}  ${r.detail}`);
console.log(`\nMOVED (${summary.moves.length})`);
for (const r of summary.moves) console.log(`  ${r.source.replace("ats-move:", "")} -> ${r.ats}:${r.slug}`);
console.log(`\nFAILING BOARDS (${summary.failingBoards.length})`);
for (const b of summary.failingBoards) console.log(`  ${b.ats}:${b.slug}  ${b.company}  ${b.lastError ?? ""}`);
if (summary.sourceErrors.length) console.log(`\nSOURCE ERRORS\n  ${summary.sourceErrors.join("\n  ")}`);
process.exit(0);
