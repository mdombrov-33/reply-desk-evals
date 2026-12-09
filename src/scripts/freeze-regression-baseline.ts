import { createHash } from "node:crypto";
import { readJson, writeJson } from "../lib/records";
import { validateGolden, type CheckResult } from "../lib/regression";
import type { RegressionBaseline } from "../lib/regression-policy";

type Report = {
  runId: string;
  version: string;
  model: string;
  configKey: string;
  datasetKey: string;
  judgeKey: string;
  totalCases: number;
  semanticExpected: number;
  semanticExecuted: number;
  hardFailures: unknown[];
  rows: { id: string; checks: CheckResult[] }[];
};

const paths = process.argv.slice(2);
if (paths.length < 2) throw new Error("Provide at least two regression reports");
const reports = paths.map((path) => readJson<Report>(path));
const first = reports[0];
const raw = readJson<unknown>("evals/golden.json");
const golden = validateGolden(raw);
const datasetKey = createHash("sha256").update(JSON.stringify(raw)).digest("hex");
const caseIds = golden.map((c) => c.id).sort();
const byId = new Map(golden.map((c) => [c.id, c]));
if (golden.some((c) => !c.checks.includes("unsupported-claim"))) {
  throw new Error("Current baseline policy requires grounding evaluation for every case");
}
if (new Set(reports.map((r) => r.runId)).size !== reports.length) {
  throw new Error("Duplicate baseline runs");
}
for (const r of reports) {
  if (r.version !== first.version || r.model !== first.model || r.configKey !== first.configKey || r.judgeKey !== first.judgeKey || r.datasetKey !== datasetKey) {
    throw new Error(`Incompatible report: ${r.runId}`);
  }
  if (r.totalCases !== golden.length || r.semanticExpected !== golden.length || r.semanticExecuted !== golden.length || r.hardFailures.length > 0) {
    throw new Error(`Incomplete or hard-gate failed run: ${r.runId}`);
  }
  if (JSON.stringify(r.rows.map((row) => row.id).sort()) !== JSON.stringify(caseIds)) {
    throw new Error(`Case mismatch: ${r.runId}`);
  }
  for (const row of r.rows) {
    const expected = [...byId.get(row.id)!.checks].sort();
    const actual = row.checks.map((c) => c.check).sort();
    if (JSON.stringify(expected) !== JSON.stringify(actual) || row.checks.some((c) => !["pass", "fail"].includes(c.verdict) || (c.check !== "unsupported-claim" && c.verdict !== "pass"))) {
      throw new Error(`Invalid check results: ${r.runId}/${row.id}`);
    }
  }
}
const failedByRun = reports.map((r) => r.rows.filter((row) => row.checks.some((c) => c.check === "unsupported-claim" && c.verdict === "fail")).map((row) => row.id));
const runPassCounts = failedByRun.map((ids) => golden.length - ids.length);
const meanPasses = runPassCounts.reduce((sum, count) => sum + count, 0) / reports.length;
const everFailed = [...new Set(failedByRun.flat())].sort();
const alwaysFailed = everFailed.filter((id) => failedByRun.every((run) => run.includes(id)));
const toleranceCases = 2;
const baseline: RegressionBaseline = {
  version: first.version, model: first.model, configKey: first.configKey,
  datasetKey, judgeKey: first.judgeKey, totalCases: golden.length, caseIds,
  sourceRuns: reports.map((r) => r.runId),
  grounding: { runPassCounts, meanPasses, meanPassRate: meanPasses / golden.length, toleranceCases, minimumPasses: Math.max(0, Math.ceil(meanPasses - toleranceCases)) },
  everFailed, alwaysFailed,
};
writeJson("evals/baseline.json", baseline);
console.log("Baseline saved: evals/baseline.json");
console.table(baseline.grounding);
console.log("Ever failed:", everFailed);
console.log("Always failed:", alwaysFailed);
