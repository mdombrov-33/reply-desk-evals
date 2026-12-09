import { existsSync } from "node:fs";
import { loadJudge } from "../lib/judge";
import { readJson, writeJson, type Case } from "../lib/records";
import { validateGolden } from "../lib/regression";
import type { RegressionBaseline } from "../lib/regression-policy";
import { CI_FIXTURE_PATH, sha256, calibrationIndex, assertNoCalibrationOverlap, validateCiFixture, type CiFixture } from "../lib/ci-fixture";

// Run on the development machine with the original, complete calibration data.
const split = readJson<Omit<CiFixture["split"], "dev" | "test"> & {dev: Case[]; test: Case[]}>("data/experiments/judge-splits.json");
if (!split.train.length || !split.dev.length || !split.test.length) {
  throw new Error("Export requires the original complete Train/Dev/Test splits, not the CI runtime snapshot");
}
if (!existsSync("data/persona.md")) throw new Error("Missing persona fixture: data/persona.md");
const lock = readJson<{judgeKey: string}>("data/experiments/judge-lock.json");
const baseline = readJson<RegressionBaseline>("evals/baseline.json");
const raw = readJson<unknown>("evals/golden.json");
const golden = validateGolden(raw);
const judge = loadJudge();
if (judge.key !== lock.judgeKey || judge.key !== baseline.judgeKey) throw new Error("Frozen judge mismatch");
if (sha256(JSON.stringify(raw)) !== baseline.datasetKey) throw new Error("Golden dataset changed");
const examples = readJson<Case[]>("evals/judge-examples.json");
// Only the training cases actually included in the judge prompt are needed for its membership check.
for (const example of examples) {
  if (!split.train.some((c) => JSON.stringify(c) === JSON.stringify(example))) throw new Error(`Invalid training example: ${example.id}`);
}
const fixture: CiFixture = {
  format: 1,
  judgeKey: judge.key,
  split: {
    criterion: split.criterion,
    rubric: split.rubric,
    rubricText: split.rubricText,
    prompt: split.prompt,
    labeler: split.labeler,
    seed: split.seed,
    train: examples,
    dev: [],
    test: [],
  },
  calibration: calibrationIndex([...split.train, ...split.dev, ...split.test]),
};
assertNoCalibrationOverlap(golden, fixture.calibration);
writeJson(CI_FIXTURE_PATH, fixture);
validateCiFixture();
console.log(`Saved ${CI_FIXTURE_PATH}`);
console.log(`Judge training examples: ${examples.length}`);
console.log(`Calibration inputs indexed: ${fixture.calibration.inputIdHashes.length}`);
console.log("Review synthetic persona, golden cases and training examples before committing. No generation or scoring calls made.");
