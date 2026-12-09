import { expect, test } from "bun:test";
import { compareGrounding, type RegressionBaseline } from "./regression-policy";
import type { CheckResult } from "./regression";

// A fixed fixture makes unit tests independent of local experiment data.
const baseline: RegressionBaseline = {
  version: "v2", model: "fixture", configKey: "fixture", datasetKey: "fixture", judgeKey: "fixture",
  totalCases: 34,
  caseIds: Array.from({ length: 34 }, (_, i) => `g-${String(i + 1).padStart(3, "0")}`),
  sourceRuns: ["run-1", "run-2"],
  grounding: { runPassCounts: [27, 31], meanPasses: 29, meanPassRate: 29 / 34, toleranceCases: 2, minimumPasses: 27 },
  everFailed: ["g-005", "g-007", "g-010", "g-016", "g-017", "g-018", "g-023", "g-029"],
  alwaysFailed: ["g-017", "g-018"],
};
function makeRows(passes: number) {
  return baseline.caseIds.map((id, index) => ({
    id, critical: false,
    checks: [{ check: "unsupported-claim", kind: "semantic", verdict: index < passes ? "pass" : "fail", reason: "Mock verdict" }] as CheckResult[],
  }));
}
test("accepts baseline mean", () => {
  expect(compareGrounding(makeRows(29), baseline).thresholdStatus).toBe("within-tolerance");
});
test("accepts tolerance boundary", () => {
  expect(compareGrounding(makeRows(27), baseline).thresholdStatus).toBe("within-tolerance");
});
test("detects below-threshold regression", () => {
  expect(compareGrounding(makeRows(26), baseline).thresholdStatus).toBe("below-threshold");
});
test("does not accept incomplete evaluation", () => {
  expect(compareGrounding(makeRows(34).slice(0, 30), baseline).thresholdStatus).toBe("incomplete");
});
test("flags newly failing cases", () => {
  const rows = makeRows(34);
  rows[0].checks[0].verdict = "fail";
  expect(compareGrounding(rows, baseline).newFailures).toContain(rows[0].id);
});
test("flags critical failures within tolerance", () => {
  const rows = makeRows(34);
  rows[0].critical = true;
  rows[0].checks[0].verdict = "fail";
  const result = compareGrounding(rows, baseline);
  expect(result.thresholdStatus).toBe("within-tolerance");
  expect(result.reviewRequired).toBe(true);
  expect(result.criticalFailures).toContain(rows[0].id);
});
