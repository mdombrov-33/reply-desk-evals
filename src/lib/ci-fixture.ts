import { createHash } from "node:crypto";
import { readJson, type Case } from "./records";
import { normalize, validateGolden, type GoldenCase } from "./regression";
import type { RegressionBaseline } from "./regression-policy";

export const CI_FIXTURE_PATH = "evals/ci-judge.json";

export function sha256(value: string) {
  return createHash("sha256").update(value).digest("hex");
}

export type CiFixture = {
  format: 1;
  judgeKey: string;
  split: {
    criterion: string;
    rubric: string;
    rubricText: string;
    prompt: string;
    labeler: string;
    seed: number;
    train: Case[];
    dev: [];
    test: [];
  };
  calibration: { inputIdHashes: string[]; messageHashes: string[] };
};

export function calibrationIndex(cases: Pick<Case, "inputId" | "message">[]) {
  return {
    inputIdHashes: [...new Set(cases.map((c) => sha256(c.inputId)))].sort(),
    messageHashes: [...new Set(cases.map((c) => sha256(normalize(c.message))))].sort(),
  };
}

export function assertNoCalibrationOverlap(golden: GoldenCase[], index: CiFixture["calibration"]) {
  const ids = new Set(index.inputIdHashes);
  const messages = new Set(index.messageHashes);
  for (const c of golden) {
    if (c.source?.inputId && ids.has(sha256(c.source.inputId))) {
      throw new Error(`Calibration input overlap: ${c.id}`);
    }
    if (messages.has(sha256(normalize(c.message)))) {
      throw new Error(`Calibration message overlap: ${c.id}`);
    }
  }
}

export function validateCiFixture() {
  const fixture = readJson<CiFixture>(CI_FIXTURE_PATH);
  const raw = readJson<unknown>("evals/golden.json");
  const golden = validateGolden(raw);
  const baseline = readJson<RegressionBaseline>("evals/baseline.json");
  const examples = readJson<Case[]>("evals/judge-examples.json");
  if (fixture.format !== 1 || fixture.judgeKey !== baseline.judgeKey) {
    throw new Error("CI fixture and baseline judge are incompatible");
  }
  if (sha256(JSON.stringify(raw)) !== baseline.datasetKey) {
    throw new Error("Golden dataset changed; baseline is stale");
  }
  if (JSON.stringify(golden.map((c) => c.id).sort()) !== JSON.stringify([...baseline.caseIds].sort()) || golden.length !== baseline.totalCases) {
    throw new Error("Baseline case IDs do not match golden cases");
  }
  if (!fixture.split.rubricText?.trim() || !fixture.split.train.length || fixture.split.dev.length || fixture.split.test.length) {
    throw new Error("Invalid minimal CI split");
  }
  if (!examples.length) throw new Error("Judge examples missing");
  for (const example of examples) {
    if (!fixture.split.train.some((c) => JSON.stringify(c) === JSON.stringify(example))) {
      throw new Error(`Judge example not found in CI training snapshot: ${example.id}`);
    }
  }
  for (const hashes of [fixture.calibration.inputIdHashes, fixture.calibration.messageHashes]) {
    if (!hashes.length || hashes.some((h) => !/^[a-f0-9]{64}$/.test(h)) || new Set(hashes).size !== hashes.length) {
      throw new Error("Invalid calibration hash index");
    }
  }
  const trainIndex = calibrationIndex(fixture.split.train);
  for (const key of ["inputIdHashes", "messageHashes"] as const) {
    if (!trainIndex[key].every((h) => fixture.calibration[key].includes(h))) {
      throw new Error("Training examples missing from calibration hash index");
    }
  }
  assertNoCalibrationOverlap(golden, fixture.calibration);
  const exampleMessages = new Set(examples.map((c) => normalize(c.message)));
  for (const c of golden) {
    if (exampleMessages.has(normalize(c.message))) throw new Error(`Judge example overlap: ${c.id}`);
  }
  return fixture;
}
