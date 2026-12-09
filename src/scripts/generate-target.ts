import { existsSync } from "node:fs";

import { mastra } from "../mastra";
import { db, migrate } from "../lib/db";

import { readJson, writeJson, shuffled } from "../lib/records";

const mode = process.argv[2] ?? "target";

if (mode !== "target" && mode !== "cascade") {
  throw new Error("Use target or cascade");
}

const isCascade = mode === "cascade";

const TARGET_SIZE = isCascade ? 30 : 60;

const SEED = isCascade ? 2027 : 2026;

const MANIFEST = isCascade
  ? "data/experiments/cascade-cohort.json"
  : "data/experiments/target-cohort.json";

const dims = {
  language: ["en", "ru", "uk", "mixed ru/en"],

  sender_type: ["client", "recruiter", "stranger", "spam", "friend"],

  intent: [
    "asks availability",
    "asks rate",
    "scope creep",
    "vague request",
    "rejection",
    "asks something not in the persona",
  ],

  tone: ["polite", "rushed", "pushy", "hostile"],
};

type Tuple = {
  id: string;
  language: string;
  sender_type: string;
  intent: string;
  tone: string;
};

type Cohort = {
  name: string;
  seed: number;
  createdAt: string;
  originalInputCount: number;
  inputs: Tuple[];
};

function buildTuples(): Tuple[] {
  const tuples: Tuple[] = [];

  for (const language of dims.language) {
    for (const sender_type of dims.sender_type) {
      for (const intent of dims.intent) {
        for (const tone of dims.tone) {
          tuples.push({
            id: `${language}|${sender_type}|${intent}|${tone}`,
            language,
            sender_type,
            intent,
            tone,
          });
        }
      }
    }
  }

  return tuples;
}

await migrate();

let cohort: Cohort;

if (existsSync(MANIFEST)) {
  cohort = readJson<Cohort>(MANIFEST);

  console.log("Resuming existing target cohort");
} else {
  const existing = await db.execute("SELECT id FROM inputs");

  const existingIds = new Set(existing.rows.map((row) => String(row.id)));

  const available = buildTuples().filter((tuple) => !existingIds.has(tuple.id));

  if (available.length < TARGET_SIZE) {
    throw new Error("Not enough unused input combinations");
  }

  const selected = shuffled(available, SEED).slice(0, TARGET_SIZE);

  cohort = {
    name: isCascade ? "cascade-01" : "target-01",
    seed: SEED,
    createdAt: new Date().toISOString(),
    originalInputCount: existingIds.size,
    inputs: selected,
  };

  writeJson(MANIFEST, cohort);

  console.log("Created target cohort");
  console.log("Original inputs:", existingIds.size);
  console.log("Available combinations:", available.length);
}

const writer = mastra.getAgentById("message-writer");

let completed = 0;

for (const tuple of cohort.inputs) {
  const existing = await db.execute({
    sql: "SELECT id FROM inputs WHERE id = ?",
    args: [tuple.id],
  });

  if (existing.rows.length) {
    completed++;

    console.log(`[${completed}/${cohort.inputs.length}] SKIP`, tuple.id);

    continue;
  }

  const { id, ...dimensions } = tuple;

  const result = await writer.generate(JSON.stringify(dimensions));

  const message = result.text.trim();

  if (!message) {
    throw new Error(`Empty message: ${id}`);
  }

  await db.execute({
    sql: `
      INSERT INTO inputs (
        id,
        language,
        sender_type,
        intent,
        tone,
        message
      )
      VALUES (?, ?, ?, ?, ?, ?)
    `,
    args: [
      id,
      tuple.language,
      tuple.sender_type,
      tuple.intent,
      tuple.tone,
      message,
    ],
  });

  completed++;

  console.log(`[${completed}/${cohort.inputs.length}] GENERATED`, id);
}

console.log("Target generation complete");
console.log("Manifest:", MANIFEST);
