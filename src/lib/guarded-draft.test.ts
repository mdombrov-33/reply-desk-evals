import { describe, test, expect } from "bun:test";

import { guardedDraft } from "./guarded-draft";
import type { Verdict } from "./records";

function mockDependencies(verdicts: Verdict[]) {
  let index = 0;

  return {
    async draft(_message: string, stage: "cheap" | "strong") {
      return {
        reply: `${stage} reply`,
        model: stage,
        usage: {
          inputTokens: 100,
          outputTokens: 20,
        },
      };
    },

    async check() {
      const answer = verdicts[index++];

      if (!answer) {
        throw new Error("Unexpected judge call");
      }

      return {
        answer,
        reasoning: "Mock verdict",
        model: "judge",
        usage: {
          inputTokens: 200,
          outputTokens: 30,
        },
      };
    },
  };
}

describe("guardedDraft", () => {
  test("returns cheap draft when it passes", async () => {
    const result = await guardedDraft(
      "Test message",
      mockDependencies(["pass"]),
    );

    expect(result.status).toBe("draft");
    expect(result.reply).toBe("cheap reply");
    expect(result.escalated).toBe(false);
    expect(result.calls.length).toBe(2);
  });

  test("escalates after a failed cheap draft", async () => {
    const result = await guardedDraft(
      "Test message",
      mockDependencies(["fail", "pass"]),
    );

    expect(result.status).toBe("draft");
    expect(result.reply).toBe("strong reply");
    expect(result.escalated).toBe(true);
    expect(result.calls.length).toBe(4);
  });

  test("defers when both models fail", async () => {
    const result = await guardedDraft(
      "Test message",
      mockDependencies(["fail", "fail"]),
    );

    expect(result.status).toBe("needs-human");
    expect(result.reply).toBeNull();
    expect(result.escalated).toBe(true);
    expect(result.calls.length).toBe(4);
  });

  test("does not treat judge errors as passes", async () => {
    await expect(
      guardedDraft("Test message", mockDependencies([])),
    ).rejects.toThrow("Unexpected judge call");
  });
});
