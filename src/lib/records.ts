import { readFileSync, writeFileSync, mkdirSync } from "node:fs";

import { dirname } from "node:path";

export type Verdict = "pass" | "fail";

export type Case = {
  id: string;
  inputId: string;
  message: string;
  reply: string;
  facts: string;
  instructions: string;
  contextJson: string;
  human: Verdict;
  note: string;
};

export function readJson<T>(path: string): T {
  return JSON.parse(readFileSync(path, "utf8")) as T;
}

export function writeJson(path: string, value: unknown) {
  mkdirSync(dirname(path), { recursive: true });

  writeFileSync(path, JSON.stringify(value, null, 2) + "\n");
}

export function rng(seed: number) {
  let x = seed >>> 0;

  return () => {
    x = (Math.imul(x, 1664525) + 1013904223) >>> 0;
    return x / 2 ** 32;
  };
}

export function shuffled<T>(items: T[], seed: number): T[] {
  const result = [...items];
  const random = rng(seed);

  for (let i = result.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));

    [result[i], result[j]] = [result[j], result[i]];
  }

  return result;
}
