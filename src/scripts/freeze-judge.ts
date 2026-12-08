import { existsSync } from "node:fs";
import { createHash } from "node:crypto";

import { loadJudge } from "../lib/judge";
import { confusion } from "../lib/stats";

import { readJson, writeJson, type Case, type Verdict } from "../lib/records";

const path = "data/experiments/judge-lock.json";

if (existsSync(path)) {
  throw new Error("Judge already frozen");
}

const judge = loadJudge();

const dataset = readJson<{
  dev: Case[];
  test: Case[];
}>("data/experiments/judge-splits.json");

type Correction = {
  id: string;
  from: Verdict;
  to: Verdict;
  reason: string;
};

function applyCorrections(cases: Case[], file: string): Case[] {
  const { changes } = readJson<{
    changes: Correction[];
  }>(file);

  const corrections = new Map(changes.map((c) => [c.id, c]));

  return cases.map((c) => {
    const correction = corrections.get(c.id);

    if (!correction) return c;

    if (c.human !== correction.from) {
      throw new Error(`Invalid correction: ${c.id}`);
    }

    return {
      ...c,
      human: correction.to,
      note: correction.reason,
    };
  });
}

function hashCases(cases: Case[]) {
  return createHash("sha256")
    .update(JSON.stringify(cases))
    .digest("hex")
    .slice(0, 12);
}

// Recover the dataset used in the actual J3 run.

const previousDev = applyCorrections(
  dataset.dev,
  "data/experiments/dev-adjudications-r1.json",
);

const previousKey = hashCases(previousDev);

const reportPath = `data/experiments/judge-dev-${judge.key}-${previousKey}.json`;

const report = readJson<{
  rows: {
    id: string;
    human: Verdict;
    judge: Verdict;
  }[];
}>(reportPath);

// Recalculate against our final adjudications.

const finalDev = applyCorrections(
  dataset.dev,
  "data/experiments/dev-adjudications-r1-v2.json",
);

const labels = new Map(finalDev.map((c) => [c.id, c.human]));

if (
  report.rows.length !== finalDev.length ||
  new Set(report.rows.map((r) => r.id)).size !== finalDev.length ||
  report.rows.some((r) => !labels.has(r.id))
) {
  throw new Error("Dev predictions do not match dataset");
}

const correctedRows = report.rows.map((row) => ({
  ...row,
  human: labels.get(row.id)!,
}));

const metrics = confusion(correctedRows);

writeJson(path, {
  version: "j3",
  criterion: "unsupported-claim",
  rubric: "r1",

  judgeKey: judge.key,
  model: judge.model,
  instructions: judge.instructions,

  devDatasetKey: hashCases(finalDev),
  testDatasetKey: hashCases(dataset.test),

  devReport: reportPath,
  devMetrics: metrics,

  frozenAt: new Date().toISOString(),
});

console.log("Judge frozen successfully");
console.log("Version: J3");
console.log("Key:", judge.key);
console.table(metrics);
