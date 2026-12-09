import { describe, expect, test } from "bun:test";

import { confusion, correctedRate, bootstrapRate } from "./stats";

import { rng } from "./records";

describe("confusion", () => {
  test("perfect judge", () => {
    const result = confusion([
      { human: "pass", judge: "pass" },
      { human: "fail", judge: "fail" },
    ]);

    expect(result.tp).toBe(1);
    expect(result.tn).toBe(1);
    expect(result.fp).toBe(0);
    expect(result.fn).toBe(0);

    expect(result.accuracy).toBe(1);
    expect(result.tpr).toBe(1);
    expect(result.tnr).toBe(1);
  });

  test("mixed predictions", () => {
    const result = confusion([
      { human: "pass", judge: "pass" },
      { human: "pass", judge: "fail" },
      { human: "fail", judge: "fail" },
      { human: "fail", judge: "pass" },
    ]);

    expect(result.tp).toBe(1);
    expect(result.tn).toBe(1);
    expect(result.fp).toBe(1);
    expect(result.fn).toBe(1);

    expect(result.accuracy).toBe(0.5);
    expect(result.tpr).toBe(0.5);
    expect(result.tnr).toBe(0.5);
  });

  test("always-pass judge", () => {
    const result = confusion([
      { human: "pass", judge: "pass" },
      { human: "pass", judge: "pass" },
      { human: "pass", judge: "pass" },
      { human: "fail", judge: "pass" },
    ]);

    expect(result.accuracy).toBe(0.75);
    expect(result.tpr).toBe(1);
    expect(result.tnr).toBe(0);
  });

  test("missing negative class", () => {
    const result = confusion([{ human: "pass", judge: "pass" }]);

    expect(result.tpr).toBe(1);
    expect(result.tnr).toBeNull();
  });

  test("empty dataset", () => {
    const result = confusion([]);

    expect(result.accuracy).toBeNull();
    expect(result.tpr).toBeNull();
    expect(result.tnr).toBeNull();
  });
});

describe("correctedRate", () => {
  test("perfect judge needs no correction", () => {
    expect(correctedRate(0.8, 1, 1)).toBeCloseTo(0.8);
  });

  test("corrects an imperfect judge", () => {
    expect(correctedRate(0.8, 0.9, 0.9)).toBeCloseTo(0.875);
  });

  test("rejects an uninformative judge", () => {
    expect(correctedRate(0.5, 0.5, 0.5)).toBeNull();
  });

  test("clamps estimates above one", () => {
    expect(correctedRate(0.95, 0.8, 0.8)).toBe(1);
  });

  test("clamps estimates below zero", () => {
    expect(correctedRate(0.05, 0.8, 0.8)).toBe(0);
  });

  test("uses our actual calibration", () => {
    expect(
      correctedRate(0.7 * (16 / 19) + 0.3 * 0.5, 16 / 19, 4 / 8),
    ).toBeCloseTo(0.7);
  });
});

describe("bootstrapRate", () => {
  test("perfect judge and all-pass target", () => {
    const result = bootstrapRate(
      [
        { human: "pass", judge: "pass" },
        { human: "fail", judge: "fail" },
      ],
      ["pass", "pass"],
      rng(42),
      100,
    );

    expect(result.invalid).toBe(0);
    expect(result.interval).toEqual([1, 1]);
  });

  test("uninformative judge produces no interval", () => {
    const result = bootstrapRate(
      [
        { human: "pass", judge: "pass" },
        { human: "fail", judge: "pass" },
      ],
      ["pass", "pass"],
      rng(42),
      100,
    );

    expect(result.invalid).toBe(100);
    expect(result.interval).toBeNull();
  });
});
