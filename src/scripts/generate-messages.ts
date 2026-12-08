import { mastra } from "../mastra";
import { db, migrate } from "../lib/db";

await migrate();

const PROMPT_VERSION = "v1";
const limit = Number(process.argv[2] ?? 120);

const agent = mastra.getAgentById("drafter");
const model = await agent.getModel();
const modelId = model.modelId;

if (!modelId) {
  throw new Error("Could not resolve drafter model ID");
}

const todo = await db.execute({
  sql: `
    SELECT i.*
    FROM inputs i
    WHERE NOT EXISTS (
      SELECT 1 FROM traces t
      WHERE t.input_id = i.id
      AND t.prompt_version = ?
    )
    LIMIT ?
  `,
  args: [PROMPT_VERSION, limit],
});

console.log(`Processing ${todo.rows.length} messages using ${modelId}`);

for (const row of todo.rows) {
  const t0 = Date.now();

  const res = await agent.generate(String(row.message));

  await db.execute({
    sql: `
      INSERT INTO traces (
        id, input_id, prompt_version, model,
        reply, latency_ms, input_tokens, output_tokens
      )
      VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    `,
    args: [
      crypto.randomUUID(),
      row.id,
      PROMPT_VERSION,
      modelId,
      res.text,
      Date.now() - t0,
      res.usage?.inputTokens ?? null,
      res.usage?.outputTokens ?? null,
    ],
  });

  console.log("Incoming:", row.message);
  console.log("Reply:", res.text);
  console.log("---");
}

console.log("Done");
