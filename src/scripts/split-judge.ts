import { existsSync, readFileSync } from "node:fs";

import { db } from "../lib/db";
import { migrateEvals } from "../lib/eval-db";

import { shuffled, writeJson, type Case, type Verdict } from "../lib/records";

await migrateEvals();

const CRITERION = "unsupported-claim";
const PROMPT = "v2";
const RUBRIC = "r1";
const LABELER = "me-r1";
const SEED = 42;

const OUT = "data/experiments/judge-splits.json";

if (existsSync(OUT)) {
  throw new Error("Dataset already split. Do not reshuffle.");
}

const result = await db.execute({
  sql: `
    SELECT
      t.id,
      t.input_id,
      i.message,
      t.reply,
      e.facts,
      e.instructions,
      e.context_json,
      l.verdict,
      l.note
    FROM criterion_labels l
    JOIN traces t ON t.id = l.trace_id
    JOIN inputs i ON i.id = t.input_id
    JOIN trace_evidence e ON e.trace_id = t.id
    WHERE l.criterion = ?
      AND l.rubric_version = ?
      AND l.labeler = ?
      AND t.prompt_version = ?
    ORDER BY t.id
  `,
  args: [CRITERION, RUBRIC, LABELER, PROMPT],
});

const cases: Case[] = result.rows.map((row) => ({
  id: String(row.id),
  inputId: String(row.input_id),
  message: String(row.message),
  reply: String(row.reply),
  facts: String(row.facts),
  instructions: String(row.instructions),
  contextJson: String(row.context_json),
  human: row.verdict as Verdict,
  note: String(row.note ?? ""),
}));

if (cases.length !== 60) {
  throw new Error(`Expected 60 labeled traces, found ${cases.length}`);
}

if (new Set(cases.map((c) => c.inputId)).size !== cases.length) {
  throw new Error("Repeated inputs detected. Group before splitting.");
}

// Examples discussed with an LLM during annotation.
// Keep these outside dev/test.

const assistedMarkers = [
  "frontend-проєкти з інтерфейсами",
  "Лендинг с дизайном, логотип",
  "Tax prep isn't something I take on",
  "Frontend-heavy задачи я не беру",
  "Если вернётесь к этому после Q3",
];

function wasAssisted(c: Case): boolean {
  return assistedMarkers.some((marker) => c.reply.includes(marker));
}

const split = {
  train: [] as Case[],
  dev: [] as Case[],
  test: [] as Case[],
};

for (const verdict of ["pass", "fail"] as const) {
  const group = cases.filter((c) => c.human === verdict);

  if (group.length < 6) {
    throw new Error(`Too few ${verdict} examples: ${group.length}`);
  }

  const assisted = group.filter(wasAssisted);

  const independent = shuffled(
    group.filter((c) => !wasAssisted(c)),
    SEED,
  );

  const trainSize = Math.max(
    2,
    assisted.length,
    Math.floor(group.length * 0.15),
  );

  const independentTrainSize = trainSize - assisted.length;

  const train = [...assisted, ...independent.slice(0, independentTrainSize)];

  const remaining = independent.slice(independentTrainSize);

  const devSize = Math.floor(remaining.length / 2);

  const dev = remaining.slice(0, devSize);
  const test = remaining.slice(devSize);

  if (dev.length < 2 || test.length < 2) {
    throw new Error(`Insufficient independent ${verdict} examples`);
  }

  split.train.push(...train);
  split.dev.push(...dev);
  split.test.push(...test);
}

writeJson(OUT, {
  criterion: CRITERION,
  rubric: RUBRIC,
  rubricText: readFileSync("evals/rubrics/unsupported-claim-r1.md", "utf8"),
  prompt: PROMPT,
  labeler: LABELER,
  seed: SEED,
  ...split,
});

console.table(
  Object.entries(split).map(([name, items]) => ({
    split: name,
    total: items.length,
    passed: items.filter((c) => c.human === "pass").length,
    failed: items.filter((c) => c.human === "fail").length,
  })),
);

console.log("Assisted examples:", cases.filter(wasAssisted).length);

console.log(`Saved dataset to ${OUT}`);
