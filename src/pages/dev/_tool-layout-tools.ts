// Demo tools for the ToolLayout fixtures (/dev/tool-layout/, dev only). Kept apart from the
// content data so the demo island can import its tool without zod. None of them is in the
// registry: they are never live, never built and never listed in a sitemap.
import type { ToolExample, ToolMeta } from "../../tools/types";

/** The demo tool's "logic.ts": the island and the worked example both call it. */
export const double = (amount: number): number => amount * 2;

const demoExample: ToolExample = {
  compute: (inputs) => {
    if (!Object.hasOwn(inputs, "amount")) throw new Error('example input "amount" is missing');
    const { amount } = inputs;
    if (typeof amount !== "number") throw new Error('example input "amount" must be a number');
    return { doubled: double(amount) };
  },
  formats: { "result.doubled": { maximumFractionDigits: 2 } },
};

const base = {
  category: "finance",
  release: 1,
  related: [],
  nextStep: null,
  example: { compute: () => ({}) },
  stateKeys: {},
  sensitiveKeys: [],
  schema: { howTo: false },
  privacy: "inputs",
  icon: "wrench",
  needs: { worker: false, wasm: [] },
} as const satisfies Omit<ToolMeta, "id" | "slugs" | "strings">;

const demo = (id: string, overrides: Partial<ToolMeta> = {}): ToolMeta => ({
  ...base,
  id,
  slugs: { en: id },
  strings: [],
  ...overrides,
});

export const demoTool = demo("demo-tool", {
  // demo-later is release 2, so the fixture shows only the three live related tools.
  related: ["demo-loan", "demo-later", "demo-budget", "demo-goal"],
  nextStep: { to: "demo-loan", map: (state) => ({ p: String(state["amount"] ?? "") }) },
  example: demoExample,
  stateKeys: { amount: "a" },
  notice: "finance",
});

/** The tools demoTool links to; demo-later is not live. */
export const demoTargets: readonly ToolMeta[] = [
  demo("demo-loan", { stateKeys: { principal: "p" } }),
  demo("demo-budget"),
  demo("demo-goal"),
  demo("demo-later", { release: 2 }),
];
