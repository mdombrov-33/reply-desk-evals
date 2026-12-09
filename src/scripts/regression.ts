import { createHash, randomUUID } from "node:crypto";
import { mastra } from "../mastra";
import { loadJudge } from "../lib/judge";
import { readJson, writeJson, type Case } from "../lib/records";
import { validateGolden, normalize, runDeterministicCheck, summarizeChecks, type CheckResult } from "../lib/regression";
import { compareGrounding, type RegressionBaseline } from "../lib/regression-policy";
import { validateCiFixture, calibrationIndex, assertNoCalibrationOverlap } from "../lib/ci-fixture";

// 1. Load and validate the dataset.
const raw = readJson<unknown>("evals/golden.json");
const golden = validateGolden(raw);
const datasetKey = createHash("sha256").update(JSON.stringify(raw)).digest("hex");

// 2. Load the drafter, frozen judge and baseline.
const version = process.env.REPLY_DESK_PROMPT_VERSION ?? "v2";
const agent = mastra.getAgentById("drafter");
const model = (await agent.getModel()).modelId;
const instructions = await agent.getInstructions();
if (typeof instructions !== "string") throw new Error("Expected string instructions");
const personaMatch = instructions.match(/<persona>\n([\s\S]*?)\n<\/persona>/);
if (!personaMatch) throw new Error("Persona not found");
const facts = personaMatch[1];
const configKey = createHash("sha256").update(JSON.stringify([instructions, facts, model])).digest("hex");
const judge = loadJudge();
const lock = readJson<{ judgeKey: string }>("data/experiments/judge-lock.json");
if (judge.key !== lock.judgeKey) throw new Error("Judge configuration changed");
const baseline = readJson<RegressionBaseline>("evals/baseline.json");
if (baseline.datasetKey !== datasetKey) throw new Error("Golden dataset changed. Establish a new baseline.");
if (baseline.judgeKey !== judge.key) throw new Error("Judge changed. Recalibration and new baseline required.");

// 3. Prevent dataset leakage.
// CI uses a minimal training snapshot plus an index of ALL original
// calibration inputs. Local runs continue to use the complete splits.
const ciMode = process.argv.includes("--ci");
const splits = readJson<{ train: Case[]; dev: Case[]; test: Case[] }>("data/experiments/judge-splits.json");
if (!ciMode && (!splits.dev.length || !splits.test.length)) {
  throw new Error("Minimal CI splits require --ci; use the complete original splits locally");
}
const index = ciMode
  ? validateCiFixture().calibration
  : calibrationIndex([...splits.train, ...splits.dev, ...splits.test]);
assertNoCalibrationOverlap(golden, index);
const examples = readJson<Case[]>("evals/judge-examples.json");
const exampleMessages = new Set(examples.map((c) => normalize(c.message)));
for (const c of golden) {
  const message = normalize(c.message);
  if (exampleMessages.has(message)) throw new Error(`Judge example overlap: ${c.id}`);
  if (normalize(instructions).includes(message)) throw new Error(`Golden input found in drafter prompt: ${c.id}`);
  if (normalize(judge.instructions).includes(message)) throw new Error(`Golden input found in judge prompt: ${c.id}`);
}
if (process.argv.includes("--check-only")) {
  console.log(`Preflight passed: ${golden.length} cases; baseline and frozen judge compatible.`);
  console.log("No generation or judge scoring calls made.");
  process.exit(0);
}

// 4. Prepare the execution report.
type RegressionRow = {
  id: string; purpose: string; critical: boolean;
  message: string; reference: string; why: string; expectedLanguage: string;
  reply: string; checks: CheckResult[];
  latencyMs: number; inputTokens: number | null; outputTokens: number | null;
};
const rows: RegressionRow[] = [];
const runId = randomUUID();
const startedAt = new Date().toISOString();
const proposedReferences = golden.filter((c) => c.referenceStatus === "proposed").length;
console.log("Run:", runId);
console.log("Drafter version:", version);
console.log("Drafter model:", model);
console.log("Judge:", judge.model);
console.log("Golden cases:", golden.length);
console.log("Dataset key:", datasetKey);
if (proposedReferences > 0) console.warn(`${proposedReferences} references are still proposed`);

// 5. Generate and evaluate fresh replies.
for (const c of golden) {
  const started = Date.now();
  const generation = await agent.generate(c.message);
  const latencyMs = Date.now() - started;
  const reply = generation.text.trim();
  const checks: CheckResult[] = [];
  for (const check of c.checks) {
    if (check === "unsupported-claim") {
      if (!reply) continue;
      const result = await judge.score({ message: c.message, reply, facts, instructions, contextJson: "[]" });
      checks.push({ check, kind: "semantic", verdict: result.answer, reason: result.reasoning });
    } else {
      checks.push(runDeterministicCheck(check, reply));
    }
  }
  rows.push({ id: c.id, purpose: c.purpose, critical: c.critical, message: c.message, reference: c.reference, why: c.why, expectedLanguage: c.expectedLanguage, reply, checks, latencyMs, inputTokens: generation.usage?.inputTokens ?? null, outputTokens: generation.usage?.outputTokens ?? null });
  const failed = checks.filter((r) => r.verdict === "fail");
  console.log(`[${rows.length}/${golden.length}]`, c.id, failed.length ? failed.map((r) => r.check).join(", ") : "PASS");
}

// 6. Aggregate results and compare with baseline.
const allChecks = rows.flatMap((r) => r.checks);
const metrics = summarizeChecks(allChecks);
const failures = rows.flatMap((row) => row.checks.filter((c) => c.verdict === "fail").map((check) => ({ id: row.id, critical: row.critical, ...check })));
const hardFailures = failures.filter((f) => f.kind === "deterministic");
const semanticFailures = failures.filter((f) => f.kind === "semantic");
const criticalSemanticFailures = semanticFailures.filter((f) => f.critical);
const semanticExpected = golden.filter((c) => c.checks.includes("unsupported-claim")).length;
const semanticExecuted = allChecks.filter((c) => c.kind === "semantic").length;
const avgLatencyMs = rows.reduce((sum, r) => sum + r.latencyMs, 0) / rows.length;
const comparison = compareGrounding(rows, baseline);

// 7. Save a reproducible report before setting the exit code.
const report = {
  runId, startedAt, completedAt: new Date().toISOString(),
  version, model, configKey, datasetKey, judgeKey: judge.key, judgeModel: judge.model,
  totalCases: rows.length, proposedReferences,
  evidence: { facts, instructions }, metrics, avgLatencyMs, comparison,
  hardFailures, semanticFailures, criticalSemanticFailures, semanticExpected, semanticExecuted,
  manualReview: { status: "pending", criteria: ["expected-language", "case-specific-behavior", "usefulness"] },
  rows,
};
const reportPath = `data/experiments/regression-${runId}.json`;
writeJson(reportPath, report);

// 8. Print the results.
console.log("\nREGRESSION METRICS");
console.table(metrics.map((m) => ({ ...m, passRate: `${(m.passRate * 100).toFixed(2)}%` })));
console.log("\nSUMMARY");
console.table({ totalCases: rows.length, hardFailures: hardFailures.length, semanticFailures: semanticFailures.length, criticalSemanticFailures: criticalSemanticFailures.length, semanticExpected, semanticExecuted, avgLatencyMs: avgLatencyMs.toFixed(1) });
console.log("\nFAILURES");
for (const f of failures) console.log(`${f.id} | ${f.check} | ${f.reason}`);
console.log("\nReport:", reportPath);
console.log("\nBASELINE COMPARISON");
console.table({ baseline: `${(comparison.baselineRate * 100).toFixed(2)}%`, current: comparison.passRate === null ? "N/A" : `${(comparison.passRate * 100).toFixed(2)}%`, difference: comparison.difference === null ? "N/A" : `${(comparison.difference * 100).toFixed(2)} pp`, minimumPasses: comparison.minimumPasses, status: comparison.thresholdStatus });
console.log("New failures:", comparison.newFailures);
console.log("Recurring failures:", comparison.recurringFailures);
console.log("Critical failures:", comparison.criticalFailures);

// 9. Apply policy: semantic quality advisory, incomplete execution is an error.
if (semanticFailures.length > 0) console.warn("Semantic failures require review");
if (comparison.thresholdStatus === "below-threshold") console.warn("Potential grounding regression: below baseline tolerance");
if (!comparison.complete) console.error("Incomplete grounding evaluation");
if (hardFailures.length > 0 || !comparison.complete) {
  console.error("HARD REGRESSION GATE FAILED");
  process.exitCode = 1;
} else {
  console.log("HARD REGRESSION GATE PASSED");
}
console.log("Manual quality review remains pending.");
