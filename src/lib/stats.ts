import type { Verdict } from "./records";

export type { Verdict } from "./records";

export type Judged = {
  human: Verdict;
  judge: Verdict;
};

export function confusion(rows: Judged[]) {
  let tp = 0;
  let tn = 0;
  let fp = 0;
  let fn = 0;

  for (const row of rows) {
    if (row.human === "pass") {
      if (row.judge === "pass") {
        tp++;
      } else {
        fn++;
      }
    } else {
      if (row.judge === "fail") {
        tn++;
      } else {
        fp++;
      }
    }
  }

  const n = rows.length;

  const actualPasses = tp + fn;
  const actualFails = tn + fp;

  return {
    n,
    tp,
    tn,
    fp,
    fn,

    accuracy: n > 0 ? (tp + tn) / n : null,

    tpr: actualPasses > 0 ? tp / actualPasses : null,

    tnr: actualFails > 0 ? tn / actualFails : null,

    fpr: actualFails > 0 ? fp / actualFails : null,

    fnr: actualPasses > 0 ? fn / actualPasses : null,
  };
}

export function correctedRate(
  observed: number,
  tpr: number,
  tnr: number,
): number | null {
  for (const value of [observed, tpr, tnr]) {
    if (!Number.isFinite(value) || value < 0 || value > 1) {
      throw new Error("Expected a probability between 0 and 1");
    }
  }

  const denominator = tpr + tnr - 1;

  if (denominator < 0.05) {
    return null;
  }

  const estimate = (observed + tnr - 1) / denominator;

  return Math.max(0, Math.min(1, estimate));
}

export function quantile(sorted: number[], p: number): number {
  if (!sorted.length) {
    throw new Error("No samples");
  }

  return sorted[Math.floor((sorted.length - 1) * p)];
}

export function bootstrapRate(
  calibration: Judged[],
  target: Verdict[],
  random: () => number,
  iterations = 2000,
) {
  const positives = calibration.filter((r) => r.human === "pass");

  const negatives = calibration.filter((r) => r.human === "fail");

  if (!positives.length || !negatives.length || !target.length) {
    throw new Error("Missing class or sample");
  }

  if (!Number.isInteger(iterations) || iterations <= 0) {
    throw new Error("Invalid iteration count");
  }

  function sample<T>(items: T[]): T[] {
    return Array.from(
      { length: items.length },
      () => items[Math.floor(random() * items.length)],
    );
  }

  const estimates: number[] = [];
  let invalid = 0;

  for (let i = 0; i < iterations; i++) {
    const resampledCalibration = [...sample(positives), ...sample(negatives)];

    const metrics = confusion(resampledCalibration);

    const resampledTarget = sample(target);

    const observed =
      resampledTarget.filter((v) => v === "pass").length /
      resampledTarget.length;

    const estimate = correctedRate(observed, metrics.tpr!, metrics.tnr!);

    if (estimate === null) {
      invalid++;
    } else {
      estimates.push(estimate);
    }
  }

  estimates.sort((a, b) => a - b);

  const interval =
    invalid / iterations > 0.05 || !estimates.length
      ? null
      : [quantile(estimates, 0.025), quantile(estimates, 0.975)];

  return {
    iterations,
    invalid,
    interval,
  };
}

export type PairedVerdict = {
  baseline: Verdict;
  treatment: Verdict;
};

export function pairedStats(pairs: PairedVerdict[]) {
  if (!pairs.length) {
    throw new Error("Empty paired dataset");
  }

  let bothPass = 0;
  let bothFail = 0;
  let improved = 0;
  let regressed = 0;

  for (const pair of pairs) {
    if (pair.baseline === "pass" && pair.treatment === "pass") {
      bothPass++;
    } else if (pair.baseline === "fail" && pair.treatment === "fail") {
      bothFail++;
    } else if (pair.baseline === "fail" && pair.treatment === "pass") {
      improved++;
    } else {
      regressed++;
    }
  }

  const n = pairs.length;

  return {
    n,
    bothPass,
    bothFail,
    improved,
    regressed,

    baselinePassRate: (bothPass + regressed) / n,

    treatmentPassRate: (bothPass + improved) / n,

    difference: (improved - regressed) / n,
  };
}

export function bootstrapPaired(
  pairs: PairedVerdict[],
  random: () => number,
  iterations = 2000,
) {
  if (!pairs.length) {
    throw new Error("Empty paired dataset");
  }

  const estimates: number[] = [];

  for (let i = 0; i < iterations; i++) {
    const sample = Array.from(
      { length: pairs.length },
      () => pairs[Math.floor(random() * pairs.length)],
    );

    estimates.push(pairedStats(sample).difference);
  }

  estimates.sort((a, b) => a - b);

  return {
    iterations,
    interval: [quantile(estimates, 0.025), quantile(estimates, 0.975)],
  };
}
