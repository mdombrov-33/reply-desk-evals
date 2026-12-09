import type { Verdict } from "./records";

export type Usage = {
  inputTokens: number | null;
  outputTokens: number | null;
};

export type DraftResult = {
  reply: string;
  model: string;
  usage: Usage;
};

export type CheckResult = {
  answer: Verdict;
  reasoning: string;
  model: string;
  usage: Usage;
};

export type Call = {
  kind: "cheap" | "strong" | "judge";
  model: string;
  latencyMs: number;
  usage: Usage;
};

export type Attempt = {
  stage: "cheap" | "strong";
  reply: string;
  verdict: Verdict;
  reasoning: string;
};

type Dependencies = {
  draft: (message: string, stage: "cheap" | "strong") => Promise<DraftResult>;

  check: (message: string, reply: string) => Promise<CheckResult>;
};

export async function guardedDraft(message: string, deps: Dependencies) {
  const calls: Call[] = [];
  const attempts: Attempt[] = [];

  for (const stage of ["cheap", "strong"] as const) {
    const draftStarted = Date.now();

    const draft = await deps.draft(message, stage);

    calls.push({
      kind: stage,
      model: draft.model,
      latencyMs: Date.now() - draftStarted,
      usage: draft.usage,
    });

    const judgeStarted = Date.now();

    const check = await deps.check(message, draft.reply);

    calls.push({
      kind: "judge",
      model: check.model,
      latencyMs: Date.now() - judgeStarted,
      usage: check.usage,
    });

    attempts.push({
      stage,
      reply: draft.reply,
      verdict: check.answer,
      reasoning: check.reasoning,
    });

    if (check.answer === "pass") {
      return {
        status: "draft" as const,
        reply: draft.reply,
        escalated: stage === "strong",
        attempts,
        calls,
      };
    }
  }

  return {
    status: "needs-human" as const,
    reply: null,
    escalated: true,
    attempts,
    calls,
  };
}
