// Review what discovery and the classifier could not settle.
//   npm run review                                   show the queue
//   npm run review -- add-board ashby:acme "Acme"    add a board
//   npm run review -- reject-board ashby:acme "why"  never consider this board again
//   npm run review -- unreject-board ashby:acme      consider it again
//   npm run review -- rejected                       list rejected boards
//   npm run review -- approve 123 ["note"]           list a "maybe" posting
//   npm run review -- reject 123 "why"               hide a posting
import { getDb } from "../src/db/client";
import {
  approveBoard,
  listRejectedBoards,
  parseBoardRef,
  rejectBoard,
  reviewPosting,
  reviewQueue,
  unrejectBoard,
} from "../src/review/review";

const db = await getDb();
const [command, arg, ...rest] = process.argv.slice(2);
const text = rest.join(" ").trim();

try {
  switch (command) {
    case undefined:
    case "list": {
      const q = await reviewQueue(db);
      console.log(`Boards to review (${q.boards.length})`);
      for (const c of q.boards) console.log(`  ${c.ats}:${c.slug}  ${c.companyName ?? ""}  ${c.detail ?? ""}  [${c.source}]`);
      console.log(`\nPostings to review (${q.postings.length})`);
      for (const p of q.postings) console.log(`  #${p.id}  ${p.company}: ${p.title}  ${p.url}`);
      console.log(`\nFailing boards (${q.failing.length})`);
      for (const b of q.failing) console.log(`  ${b.ats}:${b.slug}  ${b.company}  ${b.lastError ?? ""}`);
      break;
    }
    case "add-board": {
      const { ats, slug } = parseBoardRef(arg ?? "");
      console.log(`Added board #${await approveBoard(db, ats, slug, text || undefined)}`);
      break;
    }
    case "reject-board": {
      const { ats, slug } = parseBoardRef(arg ?? "");
      await rejectBoard(db, ats, slug, text);
      console.log(`Rejected ${ats}:${slug}`);
      break;
    }
    case "unreject-board": {
      const { ats, slug } = parseBoardRef(arg ?? "");
      console.log((await unrejectBoard(db, ats, slug)) ? `Removed ${ats}:${slug} from rejected boards` : "Not rejected");
      break;
    }
    case "rejected":
      for (const r of await listRejectedBoards(db)) console.log(`${r.ats}:${r.slug}  ${r.reason}`);
      break;
    case "approve":
    case "reject": {
      const id = Number(arg);
      if (!Number.isInteger(id)) throw new Error("Expected a posting id");
      if (command === "reject" && !text) throw new Error("A reason is required");
      const p = await reviewPosting(db, id, command === "approve" ? "match" : "reject", text || null);
      console.log(`${command === "approve" ? "Listed" : "Hidden"}: #${p.id} ${p.title}`);
      break;
    }
    default:
      throw new Error(`Unknown command "${command}". See the comment at the top of scripts/review.ts.`);
  }
} catch (err) {
  console.error(err instanceof Error ? err.message : err);
  process.exit(1);
}
process.exit(0);
