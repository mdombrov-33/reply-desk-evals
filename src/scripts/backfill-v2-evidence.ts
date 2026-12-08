import { readFileSync } from "node:fs";
import { createHash } from "node:crypto";

import { db } from "../lib/db";
import { migrateEvals } from "../lib/eval-db";

await migrateEvals();

const persona = readFileSync("data/persona.md", "utf8");
const spec = readFileSync("docs/specs/v2.md", "utf8");

const instructions =
  `You draft replies to incoming messages on behalf of Max.\n\n` +
  `<persona>\n${persona}\n</persona>\n\n` +
  `<specification>\n${spec}\n</specification>`;

const result = await db.execute(`
  SELECT id, model
  FROM traces
  WHERE prompt_version = 'v2'
    AND NOT EXISTS (
      SELECT 1
      FROM trace_evidence e
      WHERE e.trace_id = traces.id
    )
`);

for (const row of result.rows) {
  const configKey = createHash("sha256")
    .update(JSON.stringify([instructions, persona, row.model]))
    .digest("hex");

  await db.execute({
    sql: `
      INSERT INTO trace_evidence (
        trace_id,
        config_key,
        instructions,
        facts
      )
      VALUES (?, ?, ?, ?)
    `,
    args: [row.id, configKey, instructions, persona],
  });
}

console.log(`Backfilled ${result.rows.length} traces.`);
