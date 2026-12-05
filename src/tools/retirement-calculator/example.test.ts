/// <reference types="node" />
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import type { ExampleInputs } from "../types";
import { example } from "./example";

// The retirement page's prose states that the worked example falls short and that its savings
// run out before the plan ends ("…{{result.gap}} more than you will have, so the savings run out
// when you are … old"). These checks keep the frontmatter example true to that wording.

/** The frontmatter `example:` block: two-space `key: value` lines, numbers or quoted text. */
function frontmatterExample(path: string): ExampleInputs {
  const head = /^---\r?\n([\s\S]*?)\r?\n---/.exec(readFileSync(path, "utf8"))?.[1] ?? "";
  const block = /^example:\r?\n((?: {2}\S.*\r?\n?)+)/m.exec(head)?.[1] ?? "";
  const inputs: Record<string, string | number> = {};
  for (const line of block.split(/\r?\n/).filter(Boolean)) {
    const [, key = "", raw = ""] = /^ {2}(\w+):\s*(.*)$/.exec(line) ?? [];
    inputs[key] = raw.startsWith('"') ? raw.slice(1, -1) : Number(raw);
  }
  return inputs;
}

describe("the retirement worked example", () => {
  const inputs = frontmatterExample("src/content/tools/retirement-calculator/en.md");
  const result = example.compute(inputs) as {
    gap: number;
    monthsLasting: number | null;
    monthsInRetirement: number;
    compare: { early: { gap: number } };
  };

  it("falls short, so the shortfall and the monthly saving needed are shown", () => {
    expect(result.gap).toBeGreaterThan(0);
  });

  it("runs out before the age the plan ends", () => {
    expect(result.monthsLasting).not.toBeNull();
    expect(result.monthsLasting ?? 0).toBeLessThan(result.monthsInRetirement);
  });

  it("falls short when retiring early too, as the early retirement answer says", () => {
    expect(result.compare.early.gap).toBeGreaterThan(0);
  });
});
