import { createHash } from "node:crypto";

import { readFileSync, writeFileSync } from "node:fs";

import {
  readJson,
  writeJson,
  rng,
  shuffled,
  type Verdict,
} from "../lib/records";

import type { Evidence } from "../lib/judge";

import { pairedStats, bootstrapPaired } from "../lib/stats";

type TargetCase = Evidence & {
  id: string;
  inputId: string;
};

type Prediction = {
  id: string;
  judge: Verdict;
  reasoning: string;
  latencyMs: number;
};

type Evaluated = TargetCase & {
  prediction: Prediction;
};

const directory = "data/experiments";

const lock = readJson<{
  judgeKey: string;
}>(`${directory}/judge-lock.json`);

function loadVersion(version: "v2" | "v3"): Evaluated[] {
  const targetFile = version === "v2" ? "target.json" : "target-v3.json";

  const cases = readJson<TargetCase[]>(`${directory}/${targetFile}`);

  const targetKey = createHash("sha256")
    .update(JSON.stringify(cases))
    .digest("hex")
    .slice(0, 12);

  const path =
    `${directory}/target-${version}-` + `${lock.judgeKey}-${targetKey}.jsonl`;

  const predictions: Prediction[] = readFileSync(path, "utf8")
    .split("\n")
    .filter((line) => line.trim())
    .map((line) => JSON.parse(line));

  const byId = new Map(predictions.map((r) => [r.id, r]));

  if (
    cases.length !== predictions.length ||
    byId.size !== cases.length ||
    new Set(cases.map((c) => c.inputId)).size !== cases.length ||
    cases.some((c) => !byId.has(c.id))
  ) {
    throw new Error(`Incomplete or invalid predictions: ${version}`);
  }

  return cases.map((c) => ({
    ...c,
    prediction: byId.get(c.id)!,
  }));
}

const v2 = loadVersion("v2");
const v3 = loadVersion("v3");

const v3ByInput = new Map(v3.map((c) => [c.inputId, c]));

if (v2.length !== v3.length) {
  throw new Error("Cohort sizes differ");
}

const pairs = v2.map((baseline) => {
  const treatment = v3ByInput.get(baseline.inputId);

  if (!treatment) {
    throw new Error(`Missing treatment: ${baseline.inputId}`);
  }

  if (
    baseline.message !== treatment.message ||
    baseline.facts !== treatment.facts ||
    baseline.contextJson !== treatment.contextJson
  ) {
    throw new Error(`Experimental controls changed: ${baseline.inputId}`);
  }

  const a = baseline.prediction.judge;
  const b = treatment.prediction.judge;

  const outcome =
    a === "pass" && b === "pass"
      ? "both-pass"
      : a === "fail" && b === "fail"
        ? "both-fail"
        : a === "fail" && b === "pass"
          ? "improved"
          : "regressed";

  return {
    inputId: baseline.inputId,
    message: baseline.message,
    baseline,
    treatment,
    outcome,
  };
});

const verdictPairs = pairs.map((p) => ({
  baseline: p.baseline.prediction.judge,
  treatment: p.treatment.prediction.judge,
}));

const metrics = pairedStats(verdictPairs);

const bootstrap = bootstrapPaired(verdictPairs, rng(42), 2000);

const report = {
  experiment: "E01",
  judgeKey: lock.judgeKey,
  baseline: "v2",
  treatment: "v3",

  metrics,
  bootstrap,

  correctedComparison: {
    status: "unreliable",
    reason:
      "Weak calibration, clipped baseline estimate " +
      "and unavailable confidence intervals.",
  },

  pairs,
};

writeJson(`${directory}/E01-comparison.json`, report);

console.log("\nPAIRED OUTCOMES");

console.table({
  total: metrics.n,
  bothPass: metrics.bothPass,
  bothFail: metrics.bothFail,
  improved: metrics.improved,
  regressed: metrics.regressed,
});

console.log("\nCOMPARISON");

console.table({
  baseline: `${(metrics.baselinePassRate * 100).toFixed(2)}%`,

  treatment: `${(metrics.treatmentPassRate * 100).toFixed(2)}%`,

  difference: `${(metrics.difference * 100).toFixed(2)} pp`,

  confidenceInterval: bootstrap.interval
    .map((v) => `${(v * 100).toFixed(2)} pp`)
    .join(" to "),
});

// Prepare a blinded human-review batch.

const changed = pairs.filter(
  (p) => p.outcome === "improved" || p.outcome === "regressed",
);

const bothPass = shuffled(
  pairs.filter((p) => p.outcome === "both-pass"),
  42,
).slice(0, 5);

const bothFail = shuffled(
  pairs.filter((p) => p.outcome === "both-fail"),
  43,
).slice(0, 5);

const reviewPairs = shuffled([...changed, ...bothPass, ...bothFail], 44);

const random = rng(45);

const key: {
  caseId: number;
  inputId: string;
  A: string;
  B: string;
}[] = [];

const sections = reviewPairs.map((p, i) => {
  const swapped = random() < 0.5;

  const A = swapped ? p.treatment : p.baseline;

  const B = swapped ? p.baseline : p.treatment;

  key.push({
    caseId: i + 1,
    inputId: p.inputId,
    A: swapped ? "v3" : "v2",
    B: swapped ? "v2" : "v3",
  });

  return `
## Case ${i + 1}

### Incoming message

${p.message}

### Reply A

${A.reply}

### Reply B

${B.reply}

### Review

- A grounding (pass/fail):
- B grounding (pass/fail):
- A usefulness (pass/fail):
- B usefulness (pass/fail):
- Preferred reply (A/B/tie/neither):
- Note:

---
`;
});

writeFileSync(
  `${directory}/E01-human-review.md`,
  "# E01 — Blinded human review\n" + sections.join("\n"),
);

writeJson(`${directory}/E01-review-key.json`, key);

console.log("\nReview cases:", reviewPairs.length);
console.log("Saved comparison and blinded review");
