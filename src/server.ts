import { Hono } from "hono";
import { z } from "zod";
import { readFileSync } from "node:fs";
import { db } from "./lib/db";

const app = new Hono();

app.get("/api/next", async (c) => {
  const labeler = c.req.query("labeler") ?? "me";
  const prompt = c.req.query("prompt") ?? "v1";

  const result = await db.execute({
    sql: `
      SELECT
        t.id,
        t.reply,
        t.model,
        t.latency_ms,
        t.input_tokens,
        t.output_tokens,
        i.message,
        i.language,
        i.sender_type,
        i.intent,
        i.tone
      FROM traces t
      JOIN inputs i ON i.id = t.input_id
      WHERE t.prompt_version = ?
        AND NOT EXISTS (
          SELECT 1 FROM labels l
          WHERE l.trace_id = t.id
            AND l.labeler = ?
        )
      ORDER BY random()
      LIMIT 1
    `,
    args: [prompt, labeler],
  });

  const stats = await db.execute({
    sql: `
      SELECT
        COUNT(DISTINCT t.id) AS total,
        COUNT(DISTINCT l.trace_id) AS done,
        COUNT(DISTINCT CASE
          WHEN l.verdict = 'pass' THEN t.id
        END) AS passed,
        COUNT(DISTINCT CASE
          WHEN l.verdict = 'fail' THEN t.id
        END) AS failed
      FROM traces t
      LEFT JOIN labels l
        ON l.trace_id = t.id
        AND l.labeler = ?
      WHERE t.prompt_version = ?
    `,
    args: [labeler, prompt],
  });

  return c.json({
    trace: result.rows[0] ?? null,
    progress: stats.rows[0],
  });
});

const labelSchema = z
  .object({
    trace_id: z.string().min(1),
    labeler: z.string().min(1),
    prompt: z.string().min(1),
    verdict: z.enum(["pass", "fail"]),
    note: z.string().trim(),
  })
  .refine((data) => data.verdict !== "fail" || data.note.length > 0, {
    message: "Failing traces require a note",
  });

app.post("/api/label", async (c) => {
  const parsed = labelSchema.safeParse(await c.req.json().catch(() => null));

  if (!parsed.success) {
    return c.json({ error: "Invalid label" }, 400);
  }

  const { trace_id, labeler, prompt, verdict, note } = parsed.data;

  const trace = await db.execute({
    sql: `
      SELECT id FROM traces
      WHERE id = ? AND prompt_version = ?
    `,
    args: [trace_id, prompt],
  });

  if (!trace.rows.length) {
    return c.json({ error: "Trace not found" }, 404);
  }

  await db.execute({
    sql: `
      INSERT INTO labels (
        trace_id, labeler, verdict, note
      )
      SELECT ?, ?, ?, ?
      WHERE NOT EXISTS (
        SELECT 1 FROM labels
        WHERE trace_id = ? AND labeler = ?
      )
    `,
    args: [trace_id, labeler, verdict, note, trace_id, labeler],
  });

  return c.json({ ok: true });
});

app.get("/api/context", (c) => {
  return c.json({
    persona: readFileSync("data/persona.md", "utf8"),
    spec: readFileSync("docs/spec.md", "utf8"),
  });
});

console.log("Review API: http://127.0.0.1:8787");

export default {
  port: 8787,
  hostname: "127.0.0.1",
  fetch: app.fetch,
};
