import { readJson, writeJson, type Case } from "../lib/records";

const dataset = readJson<{
  train: Case[];
}>("data/experiments/judge-splits.json");

const examples = [
  ...dataset.train.filter((c) => c.human === "pass").slice(0, 2),

  ...dataset.train.filter((c) => c.human === "fail").slice(0, 2),
];

writeJson("evals/judge-examples.json", examples);

console.table(
  examples.map((c) => ({
    id: c.id,
    verdict: c.human,
    note: c.note,
  })),
);
