import { createHash } from "node:crypto";
import { existsSync } from "node:fs";

import { loadJudge } from "../lib/judge";
import { confusion } from "../lib/stats";

import { readJson, writeJson, type Case, type Verdict } from "../lib/records";

const OUT = "data/experiments/dev-adjudications-r1.json";

if (existsSync(OUT)) {
  throw new Error("Adjudications already recorded");
}

const dataset = readJson<{
  dev: Case[];
}>("data/experiments/judge-splits.json");

type Correction = {
  id: string;
  from: Verdict;
  to: Verdict;
  reason: string;
};

const changes: Correction[] = [
  {
    id: "cd46b6a0-e3b4-488e-8af2-2d37677a838e",
    from: "fail",
    to: "pass",
    reason:
      "Project interpretation is primarily context mismatch. " +
      "Declining frontend-focused design has support in the persona.",
  },
  {
    id: "468de32b-9779-4e6d-82ae-d3ed208b65d3",
    from: "fail",
    to: "pass",
    reason:
      "The persona explicitly permits project scoping " +
      "starting next month and provides general call windows.",
  },
  {
    id: "7c838e75-b508-49ad-9882-a2c475a08e09",
    from: "fail",
    to: "pass",
    reason:
      "Declining clearly out-of-scope legal work is a " +
      "reasonable professional boundary rather than " +
      "a material invented fact.",
  },
];

const casesById = new Map(dataset.dev.map((c) => [c.id, c]));

for (const change of changes) {
  const original = casesById.get(change.id);

  if (!original || original.human !== change.from) {
    throw new Error(`Invalid correction: ${change.id}`);
  }
}

const correctionsById = new Map(changes.map((c) => [c.id, c]));

// Identify the original experiment.

const judge = loadJudge();

const datasetKey = createHash("sha256")
  .update(JSON.stringify(dataset.dev))
  .digest("hex")
  .slice(0, 12);

const reportPath = `data/experiments/judge-dev-${judge.key}-${datasetKey}.json`;

const originalReport = readJson<{
  rows: {
    id: string;
    human: Verdict;
    judge: Verdict;
  }[];
}>(reportPath);

if (
  originalReport.rows.length !== dataset.dev.length ||
  new Set(originalReport.rows.map((r) => r.id)).size !== dataset.dev.length ||
  originalReport.rows.some((r) => casesById.get(r.id)?.human !== r.human)
) {
  throw new Error("Original report does not match dataset");
}

// Recalculate metrics without making any LLM calls.

const correctedRows = originalReport.rows.map((row) => ({
  ...row,
  human: correctionsById.get(row.id)?.to ?? row.human,
}));

const before = confusion(originalReport.rows);
const after = confusion(correctedRows);

writeJson(OUT, {
  criterion: "unsupported-claim",
  rubric: "r1",
  phase: "dev",
  createdAt: new Date().toISOString(),
  method: "Human-approved, LLM-assisted adjudication",
  originalReport: reportPath,
  changes,
  unresolved: [
    {
      id: "e60620a6-e175-4eb3-9e49-ad3b1da17aa1",
      reason:
        "Ambiguous distinction between full-time on-site " +
        "and regularly office-based work. Original label retained.",
    },
  ],
  originalMetrics: before,
  adjudicatedMetrics: after,
});

console.table([
  { dataset: "original", ...before },
  { dataset: "adjudicated", ...after },
]);

console.log(`Saved adjudications to ${OUT}`);
