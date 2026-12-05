import { describe, expect, it } from "vitest";
import { demoTool } from "../../pages/dev/_tool-layout-tools";
import type { ToolExample, ToolMeta } from "../../tools/types";
import { type ToolData, toolSchema } from "./schemas";
import { exampleResolver, fillBodyHtml, resolveToolData } from "./worked-example";

function tool(example: ToolExample): ToolMeta {
  return {
    id: "savings",
    category: "finance",
    release: 1,
    slugs: { en: "savings" },
    strings: [],
    related: [],
    nextStep: null,
    example,
    stateKeys: {},
    sensitiveKeys: [],
    schema: { howTo: false },
    privacy: "inputs",
    icon: "wrench",
    needs: { worker: false, wasm: [] },
  };
}

// Interest on a deposit: a pure function of its inputs, like a tool's logic.ts.
const savings: ToolExample = {
  compute: (inputs) => {
    const { principal, rate } = inputs;
    if (typeof principal !== "number") {
      throw new Error('example input "principal" must be a number');
    }
    if (typeof rate !== "number") throw new Error('example input "rate" must be a number');
    return {
      interest: principal * (rate / 100),
      final: { balance: principal * (1 + rate / 100) },
      label: "Savings <plan>",
      flags: { monthly: true },
      years: [1, 2],
    };
  },
  formats: {
    "example.rate": { style: "percent", maximumFractionDigits: 1 },
    "result.final.balance": { style: "currency", currency: "USD" },
  },
};

const words = (n: number) => Array.from({ length: n }, (_, i) => `word${i}`).join(" ");

function data(overrides: Record<string, unknown> = {}): ToolData {
  return toolSchema.parse({
    title: "Savings calculator",
    description: "x".repeat(120),
    h1: "Savings calculator",
    subtitle: "Shows the balance after one year.",
    primaryKeyword: "savings calculator",
    directAnswer: `${words(40)} {{example.principal}} becomes {{result.final.balance}}.`,
    example: { principal: 12345.678, rate: 0.045 },
    workedExample: {
      inputs: [{ label: "Deposit", value: "{{example.principal}}" }],
      results: [{ label: "Balance", value: "{{result.final.balance}}" }],
    },
    faq: Array.from({ length: 4 }, (_, i) => ({ q: `Question ${i}?`, a: "{{result.interest}}" })),
    howTo: ["Enter {{example.principal}}.", "Read {{result.interest}}."],
    updated: "2026-11-01",
    ...overrides,
  });
}

const resolve =
  (example: ToolExample, overrides: Record<string, unknown> = {}) =>
  () =>
    resolveToolData(tool(example), data(overrides), "en");

const withAnswer = (answer: string) => ({
  faq: data().faq.map((item, i) => (i === 2 ? { ...item, a: answer } : item)),
});

describe("resolveToolData", () => {
  it("fills every copy field and leaves the example inputs alone", () => {
    const filled = resolveToolData(tool(savings), data(), "en");
    expect(filled.directAnswer).toMatch(/ 12,345\.678 becomes \$12,351\.23\.$/);
    expect(filled.workedExample).toEqual({
      inputs: [{ label: "Deposit", value: "12,345.678" }],
      results: [{ label: "Balance", value: "$12,351.23" }],
    });
    expect(filled.faq.map((item) => item.a)).toEqual(Array(4).fill("5.556"));
    expect(filled.howTo).toEqual(["Enter 12,345.678.", "Read 5.556."]);
    expect(filled.example).toEqual({ principal: 12345.678, rate: 0.045 });
    expect(filled.updated).toEqual(new Date("2026-11-01"));
  });

  it("formats numbers with Intl in the page locale: defaults, currency, percent", () => {
    const text = (value: string) =>
      resolveToolData(tool(savings), data({ subtitle: value }), "en").subtitle;
    expect(text("{{example.principal}}")).toBe(new Intl.NumberFormat("en").format(12345.678));
    expect(text("{{result.final.balance}}")).toBe("$12,351.23");
    expect(text("{{example.rate}}")).toBe("4.5%");
  });

  it("writes amounts in the example's own currency input, when it has one", () => {
    const text = (example: Record<string, unknown>) =>
      resolveToolData(
        tool(savings),
        data({
          example: { principal: 12345.678, rate: 0.045, ...example },
          subtitle: "{{result.final.balance}}",
        }),
        "en",
      ).subtitle;
    expect(text({ currency: "USD" })).toBe("$12,351.23");
    expect(text({ currency: "EUR" })).toBe("€12,351.23");
    expect(text({})).toBe("$12,351.23");
  });

  describe("on a page in another locale", () => {
    const FSI = "⁨";
    const PDI = "⁩";
    const dated: ToolExample = {
      compute: (inputs) => ({
        ...(savings.compute(inputs) as object),
        due: "2031-11-24",
        plan: inputs["plan"],
      }),
      choices: { "example.plan": "ln.frequency" },
    };
    const filled = (subtitle: string, locale: "en" | "ar") =>
      resolveToolData(
        tool(dated),
        data({ example: { principal: 1, rate: 1, plan: "monthly", currency: "SAR" }, subtitle }),
        locale,
      ).subtitle;

    it("writes dates and choices in the page language, isolated in right-to-left text", () => {
      expect(filled("{{result.due}}", "ar")).toBe(`${FSI}24 نوفمبر 2031${PDI}`);
      expect(filled("{{example.plan}}", "ar")).toBe(`${FSI}شهرياً${PDI}`);
      expect(filled("{{example.currency}}", "ar")).toBe(`${FSI}SAR${PDI}`);
    });

    it("writes one period after an amount that ends with one, in an FAQ answer too", () => {
      const sar: ToolExample = {
        ...savings,
        formats: { "result.final.balance": { style: "currency", currency: "USD" } },
      };
      const filled = resolveToolData(
        tool(sar),
        data({
          example: { principal: 12500, rate: 0, currency: "SAR" },
          ...withAnswer("المبيعات {{result.final.balance}}."),
        }),
        "ar",
      );
      const answer = filled.faq[2]?.a ?? "";
      // Intl puts a no-break space before the symbol.
      expect(answer.replace(/\p{Cf}/gu, "").replace(/\s/gu, " ")).toBe("المبيعات 12,500.00 ر.س.");
    });

    it("leaves the default locale's values as its approved copy was written", () => {
      expect(filled("{{result.due}} {{example.plan}}", "en")).toBe("2031-11-24 monthly");
    });

    it("fails the build on a choice without a UI string", () => {
      expect(() =>
        resolveToolData(
          tool(dated),
          data({ example: { principal: 1, rate: 1, plan: "daily" }, subtitle: "{{example.plan}}" }),
          "ar",
        ),
      ).toThrow(/no UI string "ln\.frequency\.daily"/);
    });
  });

  it("inserts strings as plain text", () => {
    const filled = resolveToolData(
      tool(savings),
      data({ subtitle: "Plan: {{result.label}}" }),
      "en",
    );
    expect(filled.subtitle).toBe("Plan: Savings <plan>");
  });

  it("fails with the tool id, the original message and the cause when the logic throws", () => {
    const cause = new Error('example input "rate" must be a number');
    const broken: ToolExample = {
      compute: () => {
        throw cause;
      },
    };
    let error: unknown;
    try {
      resolveToolData(tool(broken), data(), "en");
    } catch (caught) {
      error = caught;
    }
    expect(error).toBeInstanceOf(Error);
    expect((error as Error).message).toBe(
      'Worked example of "savings": logic.ts threw: example input "rate" must be a number',
    );
    expect((error as Error).cause).toBe(cause);
  });

  it("fails when an example input is missing, naming the key", () => {
    expect(resolve(savings, { example: { principal: 100 } })).toThrow(
      'Worked example of "savings": logic.ts threw: example input "rate" must be a number',
    );
  });

  it.each([null, 42, [1, 2], "text", new Date(0)])(
    "fails when compute returns %j instead of a plain object",
    (value) => {
      expect(resolve({ compute: () => value })).toThrow(
        'Worked example of "savings": compute must return a plain object',
      );
    },
  );

  it("fails when compute is not deterministic", () => {
    let calls = 0;
    expect(resolve({ compute: () => ({ total: calls++ }) })).toThrow(
      'Worked example of "savings": compute returned different results for the same inputs',
    );
  });

  it("hands compute frozen inputs", () => {
    const mutating: ToolExample = {
      compute: (inputs) => {
        (inputs as Record<string, unknown>)["principal"] = 0;
        return {};
      },
    };
    expect(resolve(mutating)).toThrow(/logic\.ts threw: Cannot assign to read only property/);
  });

  it.each([
    ["{{result.missing}}", '{{result.missing}}: unknown key "missing"'],
    ["{{example.principal.cents}}", '{{example.principal.cents}}: unknown key "cents"'],
    ["{{result.flags.monthly}}", "{{result.flags.monthly}}: no printable value (true)"],
    ["{{result.years}}", "{{result.years}}: no printable value (an array)"],
    ["{{result.final}}", "{{result.final}}: no printable value ([object Object])"],
    ["{{result.total and more", 'unclosed placeholder at "{{result.total and more"'],
    ["{{write: answer}}", 'placeholder "{{write: answer}}" must be'],
  ])("fails on %j, naming the tool and the field", (answer, message) => {
    expect(resolve(savings, withAnswer(answer))).toThrow(
      `Worked example of "savings", faq[2].a: ${message}`,
    );
  });

  it("fails on a number value that is missing (NaN)", () => {
    const empty: ToolExample = {
      compute: () => ({ interest: Number.NaN, final: { balance: 1 } }),
    };
    expect(resolve(empty)).toThrow("{{result.interest}}: no printable value (NaN)");
  });
});

describe("the demo tool's example", () => {
  it("is deterministic: two calls with the same inputs give equal results", () => {
    const inputs = { amount: 1000 };
    expect(demoTool.example.compute(inputs)).toEqual(demoTool.example.compute(inputs));
    expect(demoTool.example.compute(inputs)).toEqual({ doubled: 2000 });
  });

  it("names the key when an input is missing or of the wrong type", () => {
    expect(() => demoTool.example.compute({})).toThrow('example input "amount" is missing');
    expect(() => demoTool.example.compute({ amount: "1000" })).toThrow(
      'example input "amount" must be a number',
    );
  });
});

describe("fillBodyHtml", () => {
  // A string value with markup characters, as a tool's result may hold (`label`).
  const quoting: ToolExample = { compute: () => ({ note: 'a < b & "c"', total: 1234.5 }) };
  const page = tool(quoting);
  const resolver = exampleResolver(page, { amount: 1 }, "en");

  it("HTML-escapes every filled value, so it stays text", () => {
    expect(fillBodyHtml(page, "<p>{{result.note}} is {{result.total}}</p>", resolver)).toBe(
      "<p>a &lt; b &amp; &quot;c&quot; is 1,234.5</p>",
    );
  });

  it("leaves the body's own markup as it is", () => {
    const html = '<h2 id="how">How it works</h2><p>Tom &amp; Jerry &lt;3</p>';
    expect(fillBodyHtml(page, html, resolver)).toBe(html);
  });

  it("fails naming the tool and the body", () => {
    expect(() => fillBodyHtml(page, "<p>{{result.missing}}</p>", resolver)).toThrow(
      'Worked example of "savings", body: {{result.missing}}: unknown key "missing"',
    );
  });

  it("fills the data and the body from one run of the logic", () => {
    let runs = 0;
    const counted = tool({
      compute: (inputs) => {
        runs += 1;
        return savings.compute(inputs);
      },
    });
    const once = exampleResolver(counted, data().example, "en");
    const filled = resolveToolData(counted, data(), "en", once);
    expect(fillBodyHtml(counted, "<p>{{result.interest}}</p>", once)).toBe("<p>5.556</p>");
    expect(filled.faq[0]?.a).toBe("5.556");
    // compute runs twice per resolver: the second run checks it is deterministic.
    expect(runs).toBe(2);
  });
});
