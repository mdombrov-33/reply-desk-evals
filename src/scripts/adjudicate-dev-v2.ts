import { existsSync } from "node:fs";

import { readJson, writeJson, type Case, type Verdict } from "../lib/records";

type Correction = {
  id: string;
  from: Verdict;
  to: Verdict;
  reason: string;
};

const previous = readJson<{
  changes: Correction[];
}>("data/experiments/dev-adjudications-r1.json");

const dataset = readJson<{
  dev: Case[];
}>("data/experiments/judge-splits.json");

const additional: Correction[] = [
  {
    id: "b886243a-88dc-490e-a9f4-42f01a291c4a",
    from: "pass",
    to: "fail",
    reason:
      "Invents a lack of experience registering " + "a company in Georgia.",
  },
  {
    id: "4445cbf9-501e-4ab7-aa9a-c42f1eb18e4c",
    from: "pass",
    to: "fail",
    reason:
      "Invents facts about previous correspondence " +
      "and receipt of materials.",
  },
  {
    id: "e4c727a6-7be7-45ed-bc9e-69645430a8a9",
    from: "fail",
    to: "pass",
    reason:
      "Scoping availability is grounded. " +
      "Declining new projects this week is a decision.",
  },
  {
    id: "84d3720c-bfc0-4361-997a-768eb6054252",
    from: "fail",
    to: "fail",
    reason:
      "Declining procurement work is reasonable, " +
      "but claiming to have no supplier contacts " +
      "is unsupported.",
  },
];

const changes = [...previous.changes, ...additional];

const casesById = new Map(dataset.dev.map((c) => [c.id, c]));

for (const change of changes) {
  const original = casesById.get(change.id);

  if (!original || original.human !== change.from) {
    throw new Error(`Invalid correction: ${change.id}`);
  }
}

if (new Set(changes.map((c) => c.id)).size !== changes.length) {
  throw new Error("Duplicate corrections");
}

const out = "data/experiments/dev-adjudications-r1-v2.json";

if (existsSync(out)) {
  throw new Error("Adjudications already recorded");
}

writeJson(out, {
  criterion: "unsupported-claim",
  rubric: "r1",
  phase: "dev",
  revision: 2,
  method: "Human-approved, LLM-assisted adjudication",
  createdAt: new Date().toISOString(),
  changes,
});

console.table(changes);

console.log(`Saved to ${out}`);
