import { createClient } from "@libsql/client";

export const db = createClient({ url: "file:./data/reply-desk.db" });

export async function migrate() {
  await db.batch([
    `CREATE TABLE IF NOT EXISTS inputs (
       id TEXT PRIMARY KEY,
       language TEXT, sender_type TEXT, intent TEXT, tone TEXT,
       message TEXT NOT NULL,
       created_at TEXT DEFAULT CURRENT_TIMESTAMP
     )`,
    `CREATE TABLE IF NOT EXISTS traces (
       id TEXT PRIMARY KEY,
       input_id TEXT NOT NULL REFERENCES inputs(id),
       prompt_version TEXT NOT NULL,
       model TEXT NOT NULL,
       reply TEXT NOT NULL,
       latency_ms INTEGER,
       input_tokens INTEGER, output_tokens INTEGER,
       created_at TEXT DEFAULT CURRENT_TIMESTAMP
     )`,
    `CREATE TABLE IF NOT EXISTS labels (
       id INTEGER PRIMARY KEY AUTOINCREMENT,
       trace_id TEXT NOT NULL REFERENCES traces(id),
       labeler TEXT NOT NULL, 
       note TEXT,                    
       verdict TEXT CHECK (verdict IN ('pass','fail')),
       created_at TEXT DEFAULT CURRENT_TIMESTAMP
     )`,
    `CREATE TABLE IF NOT EXISTS failure_tags (
       trace_id TEXT NOT NULL REFERENCES traces(id),
       mode TEXT NOT NULL,
       PRIMARY KEY (trace_id, mode)
     )`,
  ]);
}
