import { existsSync, readFileSync, appendFileSync, mkdirSync } from "node:fs";

import { createHash } from "node:crypto";

import { loadJudge } from "../lib/judge";

import { readJson, writeJson, type Case, type Verdict } from "../lib/records";

import { confusion } from "../lib/stats";

type EvaluationRow = {
  id: string;
  human: Verdict;
  judge: Verdict;
  reasoning: string;
  latencyMs: number;
};

const phase = process.argv[2] ?? "dev";

if (phase !== "dev" && phase !== "test") {
  throw new Error("Use dev or test");
}

const dataset = readJson<{
  train: Case[];
  dev: Case[];
  test: Case[];
}>("data/experiments/judge-splits.json");

const adjudications = readJson<{
  changes: {
    id: string;
    from: Verdict;
    to: Verdict;
    reason: string;
  }[];
}>("data/experiments/dev-adjudications-r1-v2.json");

const corrections = new Map(adjudications.changes.map((c) => [c.id, c]));

const cases =
  phase === "test"
    ? dataset.test
    : dataset.dev.map((c): Case => {
        const correction = corrections.get(c.id);

        if (!correction) return c;

        if (c.human !== correction.from) {
          throw new Error(`Unexpected label: ${c.id}`);
        }

        return {
          ...c,
          human: correction.to,
          note: correction.reason,
        };
      });

const judge = loadJudge();

const datasetKey = createHash("sha256")
  .update(JSON.stringify(cases))
  .digest("hex")
  .slice(0, 12);

if (phase === "test") {
  const lock = readJson<{
    judgeKey: string;
    testDatasetKey: string;
  }>("data/experiments/judge-lock.json");

  if (lock.judgeKey !== judge.key) {
    throw new Error("Current judge does not match frozen judge");
  }

  if (lock.testDatasetKey !== datasetKey) {
    throw new Error("Test dataset has changed since freezing");
  }
}

const directory = "data/experiments";

mkdirSync(directory, { recursive: true });

const runName = `judge-${phase}-${judge.key}-${datasetKey}`;

const path = `${directory}/${runName}.jsonl`;

const rows: EvaluationRow[] = existsSync(path)
  ? readFileSync(path, "utf8")
      .split("\n")
      .filter((line) => line.trim())
      .map((line) => JSON.parse(line))
  : [];

const completed = new Set(rows.map((row) => row.id));

console.log("Model:", judge.model);
console.log("Judge key:", judge.key);
console.log("Phase:", phase);
console.log("Dataset size:", cases.length);
console.log("Already evaluated:", completed.size);

for (const c of cases) {
  if (completed.has(c.id)) continue;

  const started = Date.now();

  const result = await judge.score(c);

  const row: EvaluationRow = {
    id: c.id,
    human: c.human,
    judge: result.answer,
    reasoning: result.reasoning,
    latencyMs: Date.now() - started,
  };

  appendFileSync(path, JSON.stringify(row) + "\n");

  rows.push(row);
  completed.add(c.id);

  const correct = row.human === row.judge;

  console.log(
    `[${rows.length}/${cases.length}]`,
    correct ? "AGREE" : "DISAGREE",
    `human=${row.human}`,
    `judge=${row.judge}`,
    `${row.latencyMs}ms`,
  );
}

const metrics = confusion(rows);

const disagreements = rows.filter((row) => row.human !== row.judge);

const casesById = new Map(cases.map((c) => [c.id, c]));

const errors = disagreements.map((row) => {
  const original = casesById.get(row.id)!;

  return {
    id: row.id,
    message: original.message,
    reply: original.reply,
    human: row.human,
    humanNote: original.note,
    judge: row.judge,
    judgeReasoning: row.reasoning,
  };
});

const averageLatencyMs =
  rows.reduce((sum, row) => sum + row.latencyMs, 0) / rows.length;

const report = {
  phase,
  judgeKey: judge.key,
  datasetKey,
  model: judge.model,
  metrics,
  averageLatencyMs,
  errors,
  rows,
};

writeJson(`${directory}/${runName}.json`, report);

console.log("\nCONFUSION MATRIX");

console.table([
  {
    human: "pass",
    judgePass: metrics.tp,
    judgeFail: metrics.fn,
  },
  {
    human: "fail",
    judgePass: metrics.fp,
    judgeFail: metrics.tn,
  },
]);

function percent(value: number | null) {
  return value === null ? "N/A" : `${(value * 100).toFixed(2)}%`;
}

console.log("\nMETRICS");

console.table({
  accuracy: percent(metrics.accuracy),
  tpr: percent(metrics.tpr),
  tnr: percent(metrics.tnr),
  fpr: percent(metrics.fpr),
  fnr: percent(metrics.fnr),
  averageLatencyMs: Math.round(averageLatencyMs),
});

console.log("\nDISAGREEMENTS");

for (const error of errors) {
  console.log("\n------------------------");
  console.log("ID:", error.id);
  console.log("Message:", error.message);
  console.log("Reply:", error.reply);
  console.log("Human:", error.human);
  console.log("Human note:", error.humanNote);
  console.log("Judge:", error.judge);
  console.log("Judge reasoning:", error.judgeReasoning);
}

console.log("\nReport:", `${directory}/${runName}.json`);
