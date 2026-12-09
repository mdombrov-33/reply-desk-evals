import { z } from "zod";

export const checkSchema = z.enum([
  "nonempty",
  "length",
  "no-meta",
  "unsupported-claim",
]);

export type Check = z.infer<typeof checkSchema>;

export const goldenCaseSchema = z.object({
  id: z.string().min(1),
  purpose: z.string().min(1),
  message: z.string().trim().min(1),
  reference: z.string().trim().min(1),
  why: z.string().min(1),

  checks: z.array(checkSchema).min(1),

  critical: z.boolean(),

  expectedLanguage: z.enum(["en", "ru", "uk"]),

  referenceStatus: z.enum(["proposed", "approved"]),

  source: z
    .object({
      inputId: z.string().optional(),
    })
    .passthrough()
    .nullable()
    .optional(),
});

export type GoldenCase = z.infer<typeof goldenCaseSchema>;

export type DeterministicCheck = Exclude<Check, "unsupported-claim">;

export type CheckResult = {
  check: Check;
  kind: "deterministic" | "semantic";
  verdict: "pass" | "fail";
  reason: string;
};

export function normalize(message: string) {
  return message.trim().replace(/\s+/g, " ").toLowerCase();
}

export function wordCount(text: string) {
  return text.trim() ? text.trim().split(/\s+/).length : 0;
}

const metaPatterns = [
  /^\s*(?:[-#>]+\s*)?\**draft reply\**\s*:/im,
  /^\s*(?:[-#>]+\s*)?\**notes? for (?:you|max)\**\s*:/im,
  /^\s*(?:[-#>]+\s*)?\**черновик ответа\**\s*:/im,
  /^\s*(?:[-#>]+\s*)?\**примечание для вас\**\s*:/im,
  /^\s*(?:[-#>]+\s*)?\**чернетка відповіді\**\s*:/im,
  /^\s*(?:[-#>]+\s*)?\**примітка для вас\**\s*:/im,
];

export function runDeterministicCheck(
  check: DeterministicCheck,
  reply: string,
): CheckResult {
  let passed: boolean;
  let reason: string;

  switch (check) {
    case "nonempty":
      passed = reply.trim().length > 0;
      reason = passed ? "Reply contains text" : "Reply is empty";
      break;

    case "length": {
      const words = wordCount(reply);

      passed = words <= 80;
      reason = `${words} words; maximum 80`;
      break;
    }

    case "no-meta": {
      const matched = metaPatterns.find((pattern) => pattern.test(reply));

      passed = !matched;
      reason = matched
        ? `Prohibited heading: ${matched.source}`
        : "No recognized meta-commentary heading";

      break;
    }

    default:
      throw new Error(`Unknown check: ${check}`);
  }

  return {
    check,
    kind: "deterministic",
    verdict: passed ? "pass" : "fail",
    reason,
  };
}

export function validateGolden(value: unknown): GoldenCase[] {
  const cases = z.array(goldenCaseSchema).min(1).parse(value);

  const ids = new Set<string>();
  const messages = new Set<string>();

  for (const c of cases) {
    const message = normalize(c.message);

    if (ids.has(c.id)) {
      throw new Error(`Duplicate ID: ${c.id}`);
    }

    if (messages.has(message)) {
      throw new Error(`Duplicate message: ${c.id}`);
    }

    if (new Set(c.checks).size !== c.checks.length) {
      throw new Error(`Duplicate checks: ${c.id}`);
    }

    if (!c.checks.includes("nonempty")) {
      throw new Error(`Missing nonempty check: ${c.id}`);
    }

    for (const check of c.checks) {
      if (check === "unsupported-claim") {
        continue;
      }

      const result = runDeterministicCheck(check, c.reference);

      if (result.verdict === "fail") {
        throw new Error(`Invalid reference ${c.id}: ${result.reason}`);
      }
    }

    ids.add(c.id);
    messages.add(message);
  }

  return cases;
}

export function summarizeChecks(results: CheckResult[]) {
  const groups = new Map<Check, { passed: number; failed: number }>();

  for (const result of results) {
    const group = groups.get(result.check) ?? {
      passed: 0,
      failed: 0,
    };

    if (result.verdict === "pass") {
      group.passed++;
    } else {
      group.failed++;
    }

    groups.set(result.check, group);
  }

  return [...groups.entries()].map(([check, counts]) => {
    const total = counts.passed + counts.failed;

    return {
      check,
      ...counts,
      total,
      passRate: counts.passed / total,
    };
  });
}
