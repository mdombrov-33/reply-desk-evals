import type { CheckResult } from "./regression";

export type RegressionBaseline = {
  version: string;
  model: string;
  configKey: string;
  datasetKey: string;
  judgeKey: string;
  totalCases: number;
  caseIds: string[];
  sourceRuns: string[];
  grounding: {
    runPassCounts: number[];
    meanPasses: number;
    meanPassRate: number;
    toleranceCases: number;
    minimumPasses: number;
  };
  everFailed: string[];
  alwaysFailed: string[];
};

type Row = { id: string; critical: boolean; checks: CheckResult[] };

export function compareGrounding(rows: Row[], baseline: RegressionBaseline) {
  const evaluated = rows.filter((row) =>
    row.checks.some((c) => c.check === "unsupported-claim"),
  );
  const failed = evaluated.filter((row) =>
    row.checks.some((c) => c.check === "unsupported-claim" && c.verdict === "fail"),
  );
  const passes = evaluated.length - failed.length;
  const complete =
    rows.length === baseline.totalCases &&
    evaluated.length === baseline.totalCases &&
    new Set(evaluated.map((r) => r.id)).size === baseline.totalCases &&
    baseline.caseIds.every((id) => evaluated.some((r) => r.id === id)) &&
    evaluated.every((r) => r.checks.filter((c) => c.check === "unsupported-claim").length === 1);
  const passRate = evaluated.length ? passes / evaluated.length : null;
  return {
    complete,
    evaluated: evaluated.length,
    passes,
    passRate,
    baselineRate: baseline.grounding.meanPassRate,
    difference: passRate === null || !complete ? null : passRate - baseline.grounding.meanPassRate,
    minimumPasses: baseline.grounding.minimumPasses,
    thresholdStatus: !complete ? "incomplete" : passes < baseline.grounding.minimumPasses ? "below-threshold" : "within-tolerance",
    newFailures: failed.filter((r) => !baseline.everFailed.includes(r.id)).map((r) => r.id),
    recurringFailures: failed.filter((r) => baseline.everFailed.includes(r.id)).map((r) => r.id),
    criticalFailures: failed.filter((r) => r.critical).map((r) => r.id),
    reviewRequired: !complete || failed.length > 0,
  };
}
