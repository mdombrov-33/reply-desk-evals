import { describe, expect, test } from "bun:test";

import { confusion } from "./stats";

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
