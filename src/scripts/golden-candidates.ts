import { db, migrate } from "../lib/db";

import { readJson, writeJson, shuffled, type Case } from "../lib/records";

await migrate();

const splits = readJson<{
  train: Case[];
  dev: Case[];
  test: Case[];
}>("data/experiments/judge-splits.json");

const calibrationCases = [...splits.train, ...splits.dev, ...splits.test];

const excludedIds = new Set(calibrationCases.map((c) => c.inputId));

function normalize(message: string) {
  return message.trim().replace(/\s+/g, " ").toLowerCase();
}

const excludedMessages = new Set(
  calibrationCases.map((c) => normalize(c.message)),
);

const result = await db.execute(`
  SELECT
    t.id AS trace_id,
    t.input_id,
    t.prompt_version,
    t.reply,
    i.message,
    i.language,
    i.sender_type,
    i.intent,
    i.tone,
    l.labeler,
    l.verdict,
    l.note
  FROM traces t
  JOIN inputs i ON i.id = t.input_id
  JOIN labels l ON l.trace_id = t.id
  WHERE t.prompt_version IN ('v1', 'v2')
  ORDER BY t.id, l.id
`);

const tagResult = await db.execute(`
  SELECT trace_id, mode
  FROM failure_tags
`);

const tagsByTrace = new Map<string, string[]>();

for (const row of tagResult.rows) {
  const id = String(row.trace_id);
  const tags = tagsByTrace.get(id) ?? [];

  tags.push(String(row.mode));
  tagsByTrace.set(id, tags);
}

type Candidate = {
  traceId: string;
  inputId: string;
  promptVersion: string;
  message: string;
  reply: string;
  language: string;
  senderType: string;
  intent: string;
  tone: string;
  labeler: string;
  verdict: string;
  note: string;
  tags: string[];
};

const candidates: Candidate[] = result.rows
  .map(
    (row): Candidate => ({
      traceId: String(row.trace_id),
      inputId: String(row.input_id),
      promptVersion: String(row.prompt_version),
      message: String(row.message),
      reply: String(row.reply),
      language: String(row.language),
      senderType: String(row.sender_type),
      intent: String(row.intent),
      tone: String(row.tone),
      labeler: String(row.labeler),
      verdict: String(row.verdict),
      note: String(row.note ?? ""),
      tags: tagsByTrace.get(String(row.trace_id)) ?? [],
    }),
  )
  .filter(
    (c) =>
      !excludedIds.has(c.inputId) &&
      !excludedMessages.has(normalize(c.message)),
  );

const failed = shuffled(
  candidates.filter((c) => c.verdict === "fail" && c.tags.length),
  42,
);

const passed = shuffled(
  candidates.filter((c) => c.verdict === "pass" && c.promptVersion === "v2"),
  43,
);

const quotas = [
  { mode: "unsupported-claim", count: 6 },
  { mode: "unnecessary-engagement", count: 4 },
  { mode: "context-mismatch", count: 4 },
  { mode: "not-ready-to-send", count: 3 },
  { mode: "too-long", count: 2 },
  { mode: "wrong-language", count: 1 },
];

const selected: {
  candidate: Candidate;
  purpose: string;
}[] = [];

const usedIds = new Set<string>();
const usedMessages = new Set<string>();

function available(c: Candidate) {
  return !usedIds.has(c.inputId) && !usedMessages.has(normalize(c.message));
}

function add(c: Candidate, purpose: string) {
  selected.push({
    candidate: c,
    purpose,
  });

  usedIds.add(c.inputId);
  usedMessages.add(normalize(c.message));
}

// Start with the rarest failure modes,
// so common modes don't consume their examples.

const orderedQuotas = [...quotas].sort(
  (a, b) =>
    failed.filter((c) => c.tags.includes(a.mode)).length -
    failed.filter((c) => c.tags.includes(b.mode)).length,
);

for (const quota of orderedQuotas) {
  const pool = failed.filter((c) => c.tags.includes(quota.mode));

  let count = 0;

  for (const candidate of pool) {
    if (count >= quota.count) break;
    if (!available(candidate)) continue;

    add(candidate, quota.mode);
    count++;
  }

  console.log(quota.mode, `${count}/${quota.count}`);
}

// Fill unused failure slots where possible.

for (const candidate of failed) {
  if (selected.length >= 20) break;
  if (!available(candidate)) continue;

  add(candidate, candidate.tags[0]);
}

// Add ordinary successful cases.

let normalCases = 0;

for (const candidate of passed) {
  if (normalCases >= 10) break;
  if (!available(candidate)) continue;

  add(candidate, "known-good");
  normalCases++;
}

// Look for an existing acceptable V2 reply
// to the same input. It still needs approval.

const passedByInput = new Map(passed.map((c) => [c.inputId, c]));

const goldenCandidates = selected.map(({ candidate: c, purpose }, index) => ({
  id: `g-${String(index + 1).padStart(3, "0")}`,

  purpose,

  source: {
    traceId: c.traceId,
    inputId: c.inputId,
    promptVersion: c.promptVersion,
    labeler: c.labeler,
    verdict: c.verdict,
    note: c.note,
    failureTags: c.tags,
  },

  dimensions: {
    language: c.language,
    senderType: c.senderType,
    intent: c.intent,
    tone: c.tone,
  },

  message: c.message,
  historicalReply: c.reply,

  proposedReference: passedByInput.get(c.inputId)?.reply ?? null,

  status: "needs-review",
}));

writeJson("data/experiments/golden-candidates.json", goldenCandidates);

console.table({
  eligibleLabeledTraces: candidates.length,
  eligibleFailures: failed.length,
  eligibleV2Passes: passed.length,
  regressionCases: selected.length - normalCases,
  normalCases,
  totalCandidates: selected.length,
});

console.log("Saved data/experiments/golden-candidates.json");
