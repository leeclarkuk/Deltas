// Score the classifier against the labelled titles: npm run eval:match
import { evaluate, loadLabelledRows, TARGET_PRECISION, TARGET_RECALL } from "../src/match/evaluate";

const e = evaluate(loadLabelledRows());
const pct = (n: number) => `${(n * 100).toFixed(1)}%`;

console.log(`${e.total} labelled titles\n`);
console.log("                 listed   not listed");
console.log(`labelled match   ${String(e.truePositives).padStart(6)}   ${String(e.falseNegatives).padStart(10)}`);
console.log(`labelled reject  ${String(e.falsePositives).padStart(6)}   ${String(e.trueNegatives).padStart(10)}\n`);
console.log(`precision ${pct(e.precision)} (target ${pct(TARGET_PRECISION)})`);
console.log(`recall    ${pct(e.recall)} (target ${pct(TARGET_RECALL)})`);

if (e.misses.length) {
  console.log("\nMisses:");
  for (const m of e.misses) {
    console.log(`  ${m.kind.padEnd(15)} ${m.row.title} (${m.row.company}) -> ${m.result.verdict}: ${m.result.reasons.join("; ")}`);
  }
}
process.exit(e.precision >= TARGET_PRECISION && e.recall >= TARGET_RECALL ? 0 : 1);
