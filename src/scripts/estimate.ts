import { appendFileSync, existsSync, readFileSync } from "node:fs";

import { createHash } from "node:crypto";

import { loadJudge, type Evidence } from "../lib/judge";

import {
  readJson,
  writeJson,
  rng,
  type Case,
  type Verdict,
} from "../lib/records";

import {
  confusion,
  correctedRate,
  bootstrapRate,
  type Judged,
} from "../lib/stats";

const judge = loadJudge();

const VERSION = process.argv[2] ?? "v2";

if (VERSION !== "v2" && VERSION !== "v3") {
  throw new Error("Use v2 or v3");
}

const lock = readJson<{
  judgeKey: string;
  testDatasetKey: string;
}>("data/experiments/judge-lock.json");

if (lock.judgeKey !== judge.key) {
  throw new Error("Judge configuration has changed");
}

const dataset = readJson<{
  test: Case[];
}>("data/experiments/judge-splits.json");

const testDatasetKey = createHash("sha256")
  .update(JSON.stringify(dataset.test))
  .digest("hex")
  .slice(0, 12);

if (testDatasetKey !== lock.testDatasetKey) {
  throw new Error("Calibration dataset has changed");
}

const calibrationPath = `data/experiments/judge-test-${judge.key}-${testDatasetKey}.json`;

type CalibrationRow = Judged & {
  id: string;
};

const calibrationReport = readJson<{
  judgeKey: string;
  datasetKey: string;
  rows: CalibrationRow[];
}>(calibrationPath);

if (
  calibrationReport.judgeKey !== judge.key ||
  calibrationReport.datasetKey !== testDatasetKey
) {
  throw new Error("Incompatible calibration report");
}

const calibration = calibrationReport.rows;

const testLabels = new Map(dataset.test.map((c) => [c.id, c.human]));

if (
  calibration.length !== dataset.test.length ||
  new Set(calibration.map((r) => r.id)).size !== calibration.length ||
  calibration.some((r) => testLabels.get(r.id) !== r.human)
) {
  throw new Error("Invalid calibration rows");
}

const metrics = confusion(calibration);

const { tpr, tnr } = metrics;

if (tpr === null || tnr === null) {
  throw new Error("Missing calibration class");
}

// Load our fresh, unlabeled target dataset.

type TargetCase = Evidence & {
  id: string;
  inputId: string;
};

const targetPath =
  VERSION === "v2"
    ? "data/experiments/target.json"
    : "data/experiments/target-v3.json";

const target = readJson<TargetCase[]>(targetPath);

if (
  !target.length ||
  new Set(target.map((c) => c.id)).size !== target.length ||
  new Set(target.map((c) => c.inputId)).size !== target.length
) {
  throw new Error("Invalid target dataset");
}

const targetKey = createHash("sha256")
  .update(JSON.stringify(target))
  .digest("hex")
  .slice(0, 12);

const runName = `target-${VERSION}-${judge.key}-${targetKey}`;

const path = `data/experiments/${runName}.jsonl`;

type TargetRow = {
  id: string;
  judge: Verdict;
  reasoning: string;
  latencyMs: number;
};

const rows: TargetRow[] = existsSync(path)
  ? readFileSync(path, "utf8")
      .split("\n")
      .filter((line) => line.trim())
      .map((line) => JSON.parse(line))
  : [];

const targetIds = new Set(target.map((c) => c.id));

if (
  new Set(rows.map((r) => r.id)).size !== rows.length ||
  rows.some((r) => !targetIds.has(r.id))
) {
  throw new Error("Invalid saved predictions");
}

const completed = new Set(rows.map((r) => r.id));

console.log("Judge:", judge.model);
console.log("Target size:", target.length);
console.log("Calibration size:", calibration.length);
console.log("TPR:", tpr);
console.log("TNR:", tnr);

// Evaluate each unlabeled target trace.

for (const c of target) {
  if (completed.has(c.id)) continue;

  const started = Date.now();

  const result = await judge.score(c);

  const row: TargetRow = {
    id: c.id,
    judge: result.answer,
    reasoning: result.reasoning,
    latencyMs: Date.now() - started,
  };

  appendFileSync(path, JSON.stringify(row) + "\n");

  rows.push(row);
  completed.add(c.id);

  console.log(
    `[${rows.length}/${target.length}]`,
    row.judge.toUpperCase(),
    `${row.latencyMs}ms`,
  );
}

// Calculate observed performance.

const verdicts = rows.map((r) => r.judge);

const passes = verdicts.filter((v) => v === "pass").length;

const failures = verdicts.length - passes;

const observed = passes / verdicts.length;

// Correct for judge measurement error.

const denominator = tpr + tnr - 1;

const unclippedEstimate =
  denominator >= 0.05 ? (observed + tnr - 1) / denominator : null;

const corrected = correctedRate(observed, tpr, tnr);

// Estimate uncertainty.

const bootstrap = bootstrapRate(calibration, verdicts, rng(42), 2000);

const report = {
  criterion: "unsupported-claim",
  promptVersion: VERSION,
  judgeVersion: "j3",
  judgeKey: judge.key,
  targetKey,
  testDatasetKey,

  calibration: metrics,

  target: {
    n: verdicts.length,
    passes,
    failures,
  },

  rawPassRate: observed,
  rawFailureRate: 1 - observed,

  correctionDenominator: denominator,
  unclippedEstimate,

  clipped:
    unclippedEstimate !== null &&
    (unclippedEstimate < 0 || unclippedEstimate > 1),

  correctedPassRate: corrected,

  correctedFailureRate: corrected === null ? null : 1 - corrected,

  bootstrap,

  createdAt: new Date().toISOString(),
};

const reportPath = `data/experiments/${runName}-report.json`;

writeJson(reportPath, report);

function percent(value: number | null) {
  return value === null ? "N/A" : `${(value * 100).toFixed(2)}%`;
}

console.log("\nCALIBRATION");
console.table(metrics);

console.log("\nTARGET ESTIMATION");

console.table({
  total: verdicts.length,
  judgePasses: passes,
  judgeFailures: failures,

  rawPassRate: percent(observed),
  rawFailureRate: percent(1 - observed),

  correctedPassRate: percent(corrected),

  correctedFailureRate: percent(corrected === null ? null : 1 - corrected),

  correctionDenominator: denominator,

  invalidBootstrapSamples: bootstrap.invalid,

  invalidBootstrapRate: percent(bootstrap.invalid / bootstrap.iterations),

  confidenceInterval: bootstrap.interval
    ? bootstrap.interval.map(percent).join(" – ")
    : "Unavailable",
});

if (report.clipped) {
  console.warn("Corrected estimate falls outside the probability range.");
}

if (!bootstrap.interval) {
  console.warn("Calibration is too unstable for our bootstrap interval.");
}

console.log("\nReport:", reportPath);
