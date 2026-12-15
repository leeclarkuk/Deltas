import { describe, expect, it } from "vitest";
import { evaluate, loadLabelledRows, TARGET_PRECISION, TARGET_RECALL } from "@/match/evaluate";

describe("labelled titles", () => {
  const e = evaluate(loadLabelledRows());
  const misses = e.misses.map((m) => `${m.kind}: ${m.row.title} -> ${m.result.verdict}`);

  it("meets the precision target", () => {
    expect(e.precision, misses.join("\n")).toBeGreaterThanOrEqual(TARGET_PRECISION);
  });

  it("meets the recall target", () => {
    expect(e.recall, misses.join("\n")).toBeGreaterThanOrEqual(TARGET_RECALL);
  });

  it("tags interns correctly", () => {
    expect(e.misses.filter((m) => m.kind === "intern flag").map((m) => m.row.title)).toEqual([]);
  });
});
