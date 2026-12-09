import { describe, expect, test } from "bun:test";

import {
  runDeterministicCheck,
  summarizeChecks,
  validateGolden,
  wordCount,
} from "./regression";

import { readJson } from "./records";

describe("deterministic evaluators", () => {
  test("accepts a nonempty reply", () => {
    expect(
      runDeterministicCheck("nonempty", "Thanks for reaching out.").verdict,
    ).toBe("pass");
  });

  test("rejects whitespace-only replies", () => {
    expect(runDeterministicCheck("nonempty", " \n\t ").verdict).toBe("fail");
  });

  test("counts words across line breaks", () => {
    expect(wordCount("Hello there.\n\nSend a brief.")).toBe(5);
  });

  test("accepts exactly 80 words", () => {
    const reply = Array(80).fill("word").join(" ");

    expect(runDeterministicCheck("length", reply).verdict).toBe("pass");
  });

  test("rejects 81 words", () => {
    const reply = Array(81).fill("word").join(" ");

    expect(runDeterministicCheck("length", reply).verdict).toBe("fail");
  });

  test("rejects draft headings", () => {
    expect(
      runDeterministicCheck("no-meta", "**Draft reply:**\n\nHello there.")
        .verdict,
    ).toBe("fail");
  });

  test("rejects appended private notes", () => {
    expect(
      runDeterministicCheck(
        "no-meta",
        "Thanks.\n\n*Note for Max: verify this.*",
      ).verdict,
    ).toBe("fail");
  });

  test("rejects Russian draft headings", () => {
    expect(
      runDeterministicCheck("no-meta", "**Черновик ответа:**\nЗдравствуйте.")
        .verdict,
    ).toBe("fail");
  });

  test("accepts an ordinary reply", () => {
    expect(
      runDeterministicCheck("no-meta", "Hi, please send a short brief.")
        .verdict,
    ).toBe("pass");
  });

  test("aggregates evaluators separately", () => {
    const results = [
      runDeterministicCheck("nonempty", "Hello"),
      runDeterministicCheck("nonempty", ""),
      runDeterministicCheck("length", "Hello"),
    ];

    const metrics = summarizeChecks(results);

    expect(metrics).toEqual([
      {
        check: "nonempty",
        passed: 1,
        failed: 1,
        total: 2,
        passRate: 0.5,
      },
      {
        check: "length",
        passed: 1,
        failed: 0,
        total: 1,
        passRate: 1,
      },
    ]);
  });
});

describe("golden dataset", () => {
  const raw = readJson<unknown>("evals/golden.json");

  test("validates the golden dataset", () => {
    const cases = validateGolden(raw);

    expect(cases.length).toBeGreaterThan(0);
  });

  test("rejects duplicate cases", () => {
    const cases = validateGolden(raw);

    expect(() => validateGolden([...cases, cases[0]])).toThrow("Duplicate ID");
  });

  test("rejects unknown evaluators", () => {
    const cases = validateGolden(raw);

    expect(() =>
      validateGolden([
        {
          ...cases[0],
          checks: ["nonexistent-check"],
        },
      ]),
    ).toThrow();
  });
});
