import { Hono } from "hono";
import { z } from "zod";
import { readFileSync } from "node:fs";

import { db } from "../lib/db";

export const criterionRoutes = new Hono();

const CRITERION = "unsupported-claim";
const RUBRIC = "r1";
const LABELER = "me-r1";

const rubricText = readFileSync(
  "evals/rubrics/unsupported-claim-r1.md",
  "utf8",
);

const cohort = `
  FROM traces t
  JOIN inputs i ON i.id = t.input_id
  JOIN trace_evidence e ON e.trace_id = t.id
  WHERE t.prompt_version = 'v2'
    AND NOT EXISTS (
      SELECT 1
      FROM labels l
      WHERE l.trace_id = t.id
        AND l.labeler = 'me-v2'
    )
`;

const unlabeled = `
  AND NOT EXISTS (
    SELECT 1
    FROM criterion_labels cl
    WHERE cl.trace_id = t.id
      AND cl.criterion = ?
      AND cl.rubric_version = ?
      AND cl.labeler = ?
  )
`;

const labelArgs = [CRITERION, RUBRIC, LABELER];

criterionRoutes.get("/next", async (c) => {
  const next = await db.execute({
    sql: `
      SELECT
        t.id,
        i.message,
        t.reply,
        e.facts,
        e.instructions
      ${cohort}
      ${unlabeled}
      ORDER BY RANDOM()
      LIMIT 1
    `,
    args: labelArgs,
  });

  const total = await db.execute(`
    SELECT COUNT(*) AS n
    ${cohort}
  `);

  const remaining = await db.execute({
    sql: `
      SELECT COUNT(*) AS n
      ${cohort}
      ${unlabeled}
    `,
    args: labelArgs,
  });

  const totalCount = Number(total.rows[0].n);
  const remainingCount = Number(remaining.rows[0].n);

  return c.json({
    trace: next.rows[0] ?? null,
    criterion: CRITERION,
    rubricVersion: RUBRIC,
    rubric: rubricText,
    labeler: LABELER,
    progress: {
      total: totalCount,
      remaining: remainingCount,
      done: totalCount - remainingCount,
    },
  });
});

const labelSchema = z.object({
  traceId: z.string().min(1),
  verdict: z.enum(["pass", "fail"]),
  note: z.string().default(""),
});

criterionRoutes.post("/label", async (c) => {
  const parsed = labelSchema.safeParse(await c.req.json());

  if (!parsed.success) {
    return c.json({ error: "Invalid label" }, 400);
  }

  const { traceId, verdict, note } = parsed.data;

  if (verdict === "fail" && !note.trim()) {
    return c.json({ error: "Failure requires a note" }, 400);
  }

  const eligible = await db.execute({
    sql: `
      SELECT t.id
      ${cohort}
      AND t.id = ?
    `,
    args: [traceId],
  });

  if (!eligible.rows.length) {
    return c.json({ error: "Trace not in review cohort" }, 404);
  }

  const result = await db.execute({
    sql: `
      INSERT INTO criterion_labels (
        trace_id,
        criterion,
        rubric_version,
        labeler,
        verdict,
        note
      )
      VALUES (?, ?, ?, ?, ?, ?)
      ON CONFLICT (
        trace_id,
        criterion,
        rubric_version,
        labeler
      ) DO NOTHING
    `,
    args: [traceId, CRITERION, RUBRIC, LABELER, verdict, note.trim()],
  });

  if (result.rowsAffected === 0) {
    return c.json({ error: "Trace already labeled" }, 409);
  }

  return c.json({ ok: true });
});
