import { describe, expect, it } from "vitest";
import { articleSchema, categorySchema, pageSchema, toolSchema } from "./schemas";

const words = (n: number) => Array.from({ length: n }, (_, i) => `word${i}`).join(" ");

const faq = Array.from({ length: 4 }, (_, i) => ({ q: `Question ${i}?`, a: `Answer ${i}.` }));

const validTool = {
  title: "Compound Interest Calculator",
  description: "x".repeat(130),
  h1: "Compound interest calculator",
  subtitle: "Shows the final balance and the interest earned, year by year.",
  primaryKeyword: "compound interest calculator",
  directAnswer: words(50),
  example: { principal: 10000, rate: 5, years: 10, frequency: "monthly" },
  workedExample: {
    inputs: [{ label: "Deposit", value: "{{example.principal}}" }],
    results: [{ label: "Final balance", value: "{{result.finalBalance}}" }],
  },
  faq,
  updated: "2026-10-31",
};

describe("toolSchema", () => {
  it("accepts a valid tool and coerces the date", () => {
    const parsed = toolSchema.parse(validTool);
    expect(parsed.updated).toEqual(new Date("2026-10-31"));
  });

  it("limits the title to 60 characters", () => {
    expect(toolSchema.safeParse({ ...validTool, title: "x".repeat(60) }).success).toBe(true);
    expect(toolSchema.safeParse({ ...validTool, title: "x".repeat(61) }).success).toBe(false);
  });

  it("requires a subtitle of at most 140 characters", () => {
    expect(toolSchema.safeParse({ ...validTool, subtitle: "x".repeat(140) }).success).toBe(true);
    expect(toolSchema.safeParse({ ...validTool, subtitle: "x".repeat(141) }).success).toBe(false);
    const { subtitle: _, ...withoutSubtitle } = validTool;
    expect(toolSchema.safeParse(withoutSubtitle).success).toBe(false);
  });

  it("keeps the description within 110–160 characters", () => {
    for (const [length, ok] of [
      [109, false],
      [110, true],
      [160, true],
      [161, false],
    ] as const) {
      const result = toolSchema.safeParse({ ...validTool, description: "x".repeat(length) });
      expect(result.success, `length ${length}`).toBe(ok);
    }
  });

  it("keeps the direct answer within 40–70 words", () => {
    for (const [count, ok] of [
      [39, false],
      [40, true],
      [70, true],
      [71, false],
    ] as const) {
      const result = toolSchema.safeParse({ ...validTool, directAnswer: words(count) });
      expect(result.success, `${count} words`).toBe(ok);
    }
  });

  it("requires 4–8 FAQ entries", () => {
    expect(toolSchema.safeParse({ ...validTool, faq: faq.slice(0, 3) }).success).toBe(false);
    const nine = Array.from({ length: 9 }, (_, i) => ({ q: `Q${i}?`, a: `A${i}.` }));
    expect(toolSchema.safeParse({ ...validTool, faq: nine }).success).toBe(false);
  });

  it("requires at least one example input", () => {
    expect(toolSchema.safeParse({ ...validTool, example: {} }).success).toBe(false);
    expect(toolSchema.safeParse({ ...validTool, example: { sizes: [800, 1200] } }).success).toBe(
      true,
    );
  });

  it("requires 1–8 worked example rows per group, each from a placeholder", () => {
    const row = { label: "Deposit", value: "{{example.principal}}" };
    const withRows = (inputs: unknown[], results: unknown[] = [row]) =>
      toolSchema.safeParse({ ...validTool, workedExample: { inputs, results } }).success;
    expect(withRows([row], Array(8).fill(row))).toBe(true);
    expect(withRows([])).toBe(false);
    expect(withRows(Array(9).fill(row))).toBe(false);
    expect(withRows([{ label: "Deposit", value: "10,000" }])).toBe(false);
    const { workedExample: _, ...rest } = validTool;
    expect(toolSchema.safeParse(rest).success).toBe(false);
  });

  it("treats howTo as optional with at least two steps", () => {
    expect(toolSchema.safeParse({ ...validTool, howTo: ["Enter the amount."] }).success).toBe(
      false,
    );
    expect(
      toolSchema.safeParse({ ...validTool, howTo: ["Enter the amount.", "Read the result."] })
        .success,
    ).toBe(true);
  });

  it("rejects a missing updated date", () => {
    const { updated: _, ...rest } = validTool;
    expect(toolSchema.safeParse(rest).success).toBe(false);
  });
});

describe("categorySchema and pageSchema", () => {
  const base = {
    title: "Finance tools",
    description: "x".repeat(120),
    h1: "Finance",
    updated: "2026-10-31",
  };

  const page = { ...base, summary: "What this page says, in two sentences.", draft: true };

  it("accept the shared fields", () => {
    expect(categorySchema.safeParse(base).success).toBe(true);
    expect(pageSchema.safeParse(page).success).toBe(true);
  });

  it("apply the description limits", () => {
    expect(pageSchema.safeParse({ ...page, description: "Too short." }).success).toBe(false);
  });

  it("require the In short summary and an explicit draft flag on text pages", () => {
    expect(pageSchema.safeParse(base).success).toBe(false);
    const { draft: _, ...noDraft } = page;
    expect(pageSchema.safeParse(noDraft).success).toBe(false);
  });
});

describe("articleSchema", () => {
  const article = {
    title: "Article",
    description: "x".repeat(120),
    h1: "Article",
    updated: "2026-11-08",
    published: "2026-11-08",
    summary: "One or two sentences.",
    tag: "guide",
    keyPoints: ["One.", "Two."],
    draft: true,
  };

  it("accepts an article with defaults for sources and FAQ", () => {
    const parsed = articleSchema.parse(article);
    expect(parsed.sources).toEqual([]);
    expect(parsed.faq).toEqual([]);
    expect(parsed.published).toEqual(new Date("2026-11-08"));
  });

  it("rejects an unknown tag, too few key points and a bad source URL", () => {
    expect(articleSchema.safeParse({ ...article, tag: "news" }).success).toBe(false);
    expect(articleSchema.safeParse({ ...article, keyPoints: ["One."] }).success).toBe(false);
    const sources = [{ title: "Source", url: "not a url" }];
    expect(articleSchema.safeParse({ ...article, sources }).success).toBe(false);
  });
});
