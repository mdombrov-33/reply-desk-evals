import { mastra } from "../mastra";
import { db } from "../lib/db";

const PROMPT_VERSION = process.env.REPLY_DESK_PROMPT_VERSION ?? "v2";
const limit = Number(process.argv[2] ?? 120);

const agent = mastra.getAgentById("drafter");
const model = await agent.getModel();

const todo = await db.execute({
  sql: `
    SELECT i.* FROM inputs i
    WHERE NOT EXISTS (
      SELECT 1 FROM traces t
      WHERE t.input_id = i.id
      AND t.prompt_version = ?
    )
    LIMIT ?
  `,
  args: [PROMPT_VERSION, limit],
});

console.log(`Processing ${todo.rows.length} messages`);

for (const [index, row] of todo.rows.entries()) {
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
      model.modelId,
      res.text,
      Date.now() - t0,
      res.usage?.inputTokens ?? null,
      res.usage?.outputTokens ?? null,
    ],
  });

  console.log(`[${index + 1}/${todo.rows.length}]`);
  console.log("Incoming:", row.message);
  console.log("Reply:", res.text);
  console.log("---");
}

console.log("Done");
