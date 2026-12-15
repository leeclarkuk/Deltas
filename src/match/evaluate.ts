import { readFileSync } from "node:fs";
import { z } from "zod";
import { classify, type Classification } from "./classify";

export const LABELLED_TITLES = "test/fixtures/labelled-titles.jsonl";

/** Precision and recall the classifier must keep on the labelled titles. */
export const TARGET_PRECISION = 0.95;
export const TARGET_RECALL = 0.9;

const Row = z.object({
  title: z.string(),
  company: z.string(),
  label: z.enum(["match", "reject"]),
  intern: z.boolean(),
  note: z.string().optional(),
  /** Plain-text description, only for rows where it decides the label. */
  text: z.string().optional(),
  language: z.string().nullable().optional(),
});
export type LabelledRow = z.infer<typeof Row>;

export interface Miss {
  row: LabelledRow;
  result: Classification;
  kind: "false positive" | "false negative" | "intern flag";
}

export interface Evaluation {
  total: number;
  truePositives: number;
  falsePositives: number;
  falseNegatives: number;
  trueNegatives: number;
  precision: number;
  recall: number;
  misses: Miss[];
}

export function loadLabelledRows(path = LABELLED_TITLES): LabelledRow[] {
  return readFileSync(path, "utf8")
    .split("\n")
    .filter((line) => line.trim())
    .map((line, i) => {
      try {
        return Row.parse(JSON.parse(line));
      } catch (err) {
        throw new Error(`${path}:${i + 1}: ${err instanceof Error ? err.message : String(err)}`);
      }
    });
}

/** Only "match" is published, so "maybe" counts as not listed. */
export function evaluate(rows: LabelledRow[]): Evaluation {
  const misses: Miss[] = [];
  let tp = 0, fp = 0, fn = 0, tn = 0;
  for (const row of rows) {
    const result = classify({ title: row.title, descriptionHtml: row.text ?? "", language: row.language ?? null });
    const listed = result.verdict === "match";
    if (listed && row.label === "match") tp++;
    else if (listed) (fp++, misses.push({ row, result, kind: "false positive" }));
    else if (row.label === "match") (fn++, misses.push({ row, result, kind: "false negative" }));
    else tn++;
    if (listed && row.label === "match" && result.intern !== row.intern) {
      misses.push({ row, result, kind: "intern flag" });
    }
  }
  return {
    total: rows.length,
    truePositives: tp,
    falsePositives: fp,
    falseNegatives: fn,
    trueNegatives: tn,
    precision: tp + fp ? tp / (tp + fp) : 1,
    recall: tp + fn ? tp / (tp + fn) : 1,
    misses,
  };
}
