import { createHash, randomUUID } from "node:crypto";

import { mastra } from "../mastra";
import { db } from "../lib/db";
import { migrateEvals } from "../lib/eval-db";

import { readJson, writeJson } from "../lib/records";

import type { Evidence } from "../lib/judge";

const VERSION = process.env.REPLY_DESK_PROMPT_VERSION ?? "v2";

if (VERSION !== "v2" && VERSION !== "v3") {
  throw new Error("Use v2 or v3");
}

const cohort = readJson<{
  name: string;
  inputs: { id: string }[];
}>("data/experiments/target-cohort.json");

const splits = readJson<{
  train: { inputId: string }[];
  dev: { inputId: string }[];
  test: { inputId: string }[];
}>("data/experiments/judge-splits.json");

const calibrationIds = new Set(
  [...splits.train, ...splits.dev, ...splits.test].map((c) => c.inputId),
);

const targetIds = cohort.inputs.map((c) => c.id);

if (targetIds.length !== 60 || new Set(targetIds).size !== targetIds.length) {
  throw new Error("Invalid target cohort");
}

for (const id of targetIds) {
  if (calibrationIds.has(id)) {
    throw new Error(`Dataset overlap: ${id}`);
  }
}

await migrateEvals();

const agent = mastra.getAgentById("drafter");

// Capture the active agent configuration.

const model = await agent.getModel();
const modelId = model.modelId;

const instructions = await agent.getInstructions();

if (typeof instructions !== "string") {
  throw new Error("Expected string instructions");
}

const personaMatch = instructions.match(/<persona>\n([\s\S]*?)\n<\/persona>/);

if (!personaMatch) {
  throw new Error("Persona not found in instructions");
}

const facts = personaMatch[1];

// Each generation is an independent, single-turn request.
const contextJson = "[]";

const configKey = createHash("sha256")
  .update(JSON.stringify([instructions, facts, modelId]))
  .digest("hex");

// Verify that V2 hasn't changed since our original experiment.

const historical = await db.execute({
  sql: `
    SELECT DISTINCT
      e.instructions,
      t.model
    FROM traces t
    JOIN trace_evidence e ON e.trace_id = t.id
    WHERE t.prompt_version = ?
  `,
  args: [VERSION],
});

if (VERSION === "v2" && !historical.rows.length) {
  throw new Error("Missing historical V2 evidence");
}

if (
  historical.rows.some(
    (r) =>
      String(r.instructions) !== instructions || String(r.model) !== modelId,
  )
) {
  throw new Error(`Current ${VERSION} differs from historical evidence`);
}

if (VERSION === "v3") {
  const baseline = readJson<(Evidence & { id: string; inputId: string })[]>(
    "data/experiments/target.json",
  );

  const baselineIds = new Set(baseline.map((c) => c.inputId));

  if (
    baseline.length !== targetIds.length ||
    baselineIds.size !== targetIds.length ||
    targetIds.some((id) => !baselineIds.has(id))
  ) {
    throw new Error("Baseline and treatment inputs differ");
  }

  if (baseline.some((c) => c.facts !== facts)) {
    throw new Error("Persona changed between V2 and V3");
  }

  const baselineModels = await db.execute({
    sql: `
      SELECT DISTINCT model
      FROM traces
      WHERE prompt_version = 'v2'
    `,
  });

  if (
    !baselineModels.rows.length ||
    baselineModels.rows.some((r) => String(r.model) !== modelId)
  ) {
    throw new Error("Model changed between V2 and V3");
  }
}

type TargetCase = Evidence & {
  id: string;
  inputId: string;
};

const target: TargetCase[] = [];

console.log("Cohort:", cohort.name);
console.log("Version:", VERSION);
console.log("Model:", modelId);
console.log("Config key:", configKey);

for (const inputId of targetIds) {
  const input = await db.execute({
    sql: `
      SELECT message
      FROM inputs
      WHERE id = ?
    `,
    args: [inputId],
  });

  if (!input.rows.length) {
    throw new Error(`Missing input: ${inputId}`);
  }

  const message = String(input.rows[0].message);

  const existing = await db.execute({
    sql: `
      SELECT
        t.id,
        t.reply,
        e.config_key,
        e.instructions,
        e.facts,
        e.context_json
      FROM traces t
      LEFT JOIN trace_evidence e
        ON e.trace_id = t.id
      WHERE t.input_id = ?
        AND t.prompt_version = ?
    `,
    args: [inputId, VERSION],
  });

  if (existing.rows.length > 1) {
    throw new Error(`Duplicate traces: ${inputId}`);
  }

  if (existing.rows.length === 1) {
    const row = existing.rows[0];

    if (row.config_key !== configKey) {
      throw new Error(`Missing or incompatible evidence: ${inputId}`);
    }

    target.push({
      id: String(row.id),
      inputId,
      message,
      reply: String(row.reply),
      instructions: String(row.instructions),
      facts: String(row.facts),
      contextJson: String(row.context_json),
    });

    console.log(`[${target.length}/${targetIds.length}] SKIP`, inputId);

    continue;
  }

  const started = Date.now();

  const result = await agent.generate(message);

  const latencyMs = Date.now() - started;
  const reply = result.text.trim();

  if (!reply) {
    throw new Error(`Empty reply: ${inputId}`);
  }

  const traceId = randomUUID();

  await db.batch(
    [
      {
        sql: `
          INSERT INTO traces (
            id,
            input_id,
            prompt_version,
            model,
            reply,
            latency_ms,
            input_tokens,
            output_tokens
          )
          VALUES (?, ?, ?, ?, ?, ?, ?, ?)
        `,
        args: [
          traceId,
          inputId,
          VERSION,
          modelId,
          reply,
          latencyMs,
          result.usage?.inputTokens ?? null,
          result.usage?.outputTokens ?? null,
        ],
      },
      {
        sql: `
          INSERT INTO trace_evidence (
            trace_id,
            config_key,
            instructions,
            facts,
            context_json
          )
          VALUES (?, ?, ?, ?, ?)
        `,
        args: [traceId, configKey, instructions, facts, contextJson],
      },
    ],
    "write",
  );

  target.push({
    id: traceId,
    inputId,
    message,
    reply,
    facts,
    instructions,
    contextJson,
  });

  console.log(
    `[${target.length}/${targetIds.length}] GENERATED`,
    `${latencyMs}ms`,
    inputId,
  );
}

const outputPath =
  VERSION === "v2"
    ? "data/experiments/target.json"
    : "data/experiments/target-v3.json";

writeJson(outputPath, target);

console.log("Target traces:", target.length);
console.log("Saved:", outputPath);
