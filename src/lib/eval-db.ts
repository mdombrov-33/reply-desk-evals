import { db, migrate } from "./db";

export async function migrateEvals() {
  await migrate();

  await db.batch(
    [
      `CREATE TABLE IF NOT EXISTS trace_evidence (
        trace_id TEXT PRIMARY KEY REFERENCES traces(id),
        config_key TEXT NOT NULL,
        instructions TEXT NOT NULL,
        facts TEXT NOT NULL,
        context_json TEXT NOT NULL DEFAULT '[]'
      )`,

      `CREATE TABLE IF NOT EXISTS criterion_labels (
        trace_id TEXT NOT NULL REFERENCES traces(id),
        criterion TEXT NOT NULL,
        rubric_version TEXT NOT NULL,
        labeler TEXT NOT NULL,
        verdict TEXT NOT NULL
          CHECK(verdict IN ('pass', 'fail')),
        note TEXT NOT NULL DEFAULT '',
        PRIMARY KEY (
          trace_id,
          criterion,
          rubric_version,
          labeler
        )
      )`,
    ],
    "write",
  );
}
