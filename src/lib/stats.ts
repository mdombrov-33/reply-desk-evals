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
