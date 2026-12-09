import { appendFileSync, existsSync, readFileSync } from "node:fs";

import { createHash } from "node:crypto";
import { Agent } from "@mastra/core/agent";

import { mastra } from "../mastra";
import { db, migrate } from "../lib/db";

import { loadJudge } from "../lib/judge";

import { guardedDraft, type Call } from "../lib/guarded-draft";

import { readJson, writeJson } from "../lib/records";

const VERSION = process.env.REPLY_DESK_PROMPT_VERSION ?? "v2";

if (VERSION !== "v2") {
  throw new Error("This experiment requires V2");
}

const strongModel = process.env.STRONG_DRAFTER_MODEL;

if (!strongModel) {
  throw new Error("Missing STRONG_DRAFTER_MODEL");
}

const judge = loadJudge();

const lock = readJson<{
  judgeKey: string;
}>("data/experiments/judge-lock.json");

if (judge.key !== lock.judgeKey) {
  throw new Error("Judge configuration changed");
}

await migrate();

// Reuse the existing V2 agent.

const cheap = mastra.getAgentById("drafter");

const instructions = await cheap.getInstructions();

if (typeof instructions !== "string") {
  throw new Error("Expected string instructions");
}

const cheapModel = (await cheap.getModel()).modelId;

const personaMatch = instructions.match(/<persona>\n([\s\S]*?)\n<\/persona>/);

if (!personaMatch) {
  throw new Error("Persona not found");
}

const facts = personaMatch[1];

// Ensure we are still using our baseline configuration.

const baseline = readJson<
  {
    instructions: string;
    facts: string;
  }[]
>("data/experiments/target.json");

if (
  !baseline.length ||
  baseline.some((c) => c.instructions !== instructions || c.facts !== facts)
) {
  throw new Error("Baseline configuration changed");
}

const historicalModels = await db.execute(`
  SELECT DISTINCT model
  FROM traces
  WHERE prompt_version = 'v2'
`);

if (
  !historicalModels.rows.length ||
  historicalModels.rows.some((r) => String(r.model) !== cheapModel)
) {
  throw new Error("Baseline model changed");
}

// Same instructions, stronger model.

const strong = new Agent({
  id: "cascade-strong",
  name: "Cascade Strong Drafter",
  model: strongModel as never,
  instructions,
});

const strongModelId = (await strong.getModel()).modelId;

if (strongModelId === cheapModel) {
  throw new Error("Cascade models must differ");
}

// Load the frozen input cohort.

const cohort = readJson<{
  inputs: { id: string }[];
}>("data/experiments/cascade-cohort.json");

if (
  cohort.inputs.length !== 30 ||
  new Set(cohort.inputs.map((c) => c.id)).size !== 30
) {
  throw new Error("Invalid cascade cohort");
}

const cases: {
  id: string;
  message: string;
}[] = [];

for (const input of cohort.inputs) {
  const result = await db.execute({
    sql: "SELECT message FROM inputs WHERE id = ?",
    args: [input.id],
  });

  if (!result.rows.length) {
    throw new Error(`Missing input: ${input.id}`);
  }

  cases.push({
    id: input.id,
    message: String(result.rows[0].message),
  });
}

// Fingerprint the experiment.

const runKey = createHash("sha256")
  .update(
    JSON.stringify({
      cases,
      instructions,
      cheapModel,
      strongModel,
      strongModelId,
      judgeKey: judge.key,
    }),
  )
  .digest("hex")
  .slice(0, 12);

const path = `data/experiments/cascade-${runKey}.jsonl`;

type Row = {
  id: string;
  message: string;
  result: Awaited<ReturnType<typeof guardedDraft>>;
};

const rows: Row[] = existsSync(path)
  ? readFileSync(path, "utf8")
      .split("\n")
      .filter((line) => line.trim())
      .map((line) => JSON.parse(line))
  : [];

const completed = new Set(rows.map((r) => r.id));

const expected = new Set(cases.map((c) => c.id));

if (completed.size !== rows.length || rows.some((r) => !expected.has(r.id))) {
  throw new Error("Invalid saved cascade results");
}

for (const c of cases) {
  if (completed.has(c.id)) continue;

  const result = await guardedDraft(c.message, {
    async draft(message, stage) {
      const agent = stage === "cheap" ? cheap : strong;

      const model = stage === "cheap" ? cheapModel : strongModelId;

      const res = await agent.generate(message);

      if (!res.text.trim()) {
        throw new Error("Empty draft");
      }

      return {
        reply: res.text.trim(),
        model,

        usage: {
          inputTokens: res.usage?.inputTokens ?? null,

          outputTokens: res.usage?.outputTokens ?? null,
        },
      };
    },

    async check(message, reply) {
      const result = await judge.score({
        message,
        reply,
        facts,
        instructions,
        contextJson: "[]",
      });

      return {
        ...result,
        model: judge.model,
      };
    },
  });

  const row: Row = {
    id: c.id,
    message: c.message,
    result,
  };

  appendFileSync(path, JSON.stringify(row) + "\n");

  rows.push(row);
  completed.add(c.id);

  console.log(
    `[${rows.length}/${cases.length}]`,
    result.status,
    `escalated=${result.escalated}`,
    `calls=${result.calls.length}`,
  );
}

// Aggregate experiment telemetry.

const n = rows.length;

const escalated = rows.filter((r) => r.result.escalated).length;

const deferred = rows.filter((r) => r.result.status === "needs-human").length;

const returned = n - deferred;

const allCalls = rows.flatMap((r) => r.result.calls);

const baselineCalls = rows.map((r) => r.result.calls[0]);

function sumUsage(calls: Call[], field: "inputTokens" | "outputTokens") {
  if (calls.some((c) => c.usage[field] === null)) {
    return null;
  }

  return calls.reduce((sum, c) => sum + c.usage[field]!, 0);
}

function summarizeCalls(calls: Call[]) {
  return {
    calls: calls.length,

    avgLatencyMs: calls.reduce((sum, c) => sum + c.latencyMs, 0) / n,

    inputTokens: sumUsage(calls, "inputTokens"),

    outputTokens: sumUsage(calls, "outputTokens"),
  };
}

const baselineMetrics = summarizeCalls(baselineCalls);

const cascadeMetrics = summarizeCalls(allCalls);

const modelGroups = new Map<string, Call[]>();

for (const call of allCalls) {
  const key = `${call.kind}|${call.model}`;

  const group = modelGroups.get(key) ?? [];

  group.push(call);
  modelGroups.set(key, group);
}

const usageByModel = [...modelGroups.entries()].map(([key, calls]) => ({
  model: key,
  ...summarizeCalls(calls),
}));

const report = {
  experiment: "E02-cascade",
  runKey,
  n,
  judgeKey: judge.key,
  cheapModel,
  strongModel: strongModelId,

  escalated,
  escalationRate: escalated / n,

  deferred,
  deferralRate: deferred / n,

  returned,
  coverage: returned / n,

  baseline: baselineMetrics,
  cascade: cascadeMetrics,
  usageByModel,

  rows,
};

writeJson(`data/experiments/cascade-${runKey}-report.json`, report);

console.log("\nCASCADE OUTCOMES");

console.table({
  total: n,
  escalated,
  escalationRate: `${((escalated / n) * 100).toFixed(2)}%`,
  deferred,
  returned,
  coverage: `${((returned / n) * 100).toFixed(2)}%`,
});

console.log("\nBASELINE VS CASCADE");

console.table({
  baseline: baselineMetrics,
  cascade: cascadeMetrics,
});

console.log("\nUSAGE BY MODEL");

console.table(usageByModel);

console.log("\nReport key:", runKey);
