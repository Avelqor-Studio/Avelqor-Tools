import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import rulesJson from "../../data/payroll/gb.json";
import type { UkPayrollRules } from "../../data/payroll/schema";
import { contentFormatters } from "../../i18n";
import { loadUkTakeHome } from "../../lib/payroll/load";
import { islandData, rulesSources } from "./island-data";
import {
  codec,
  DEFAULTS,
  decodeState,
  evaluate,
  shareState,
  type TakeHomeContext,
  type TakeHomeDraft,
} from "./take-home-tool";
import tool from "./tool";

const data = islandData();
const gbp = contentFormatters("en").number({ style: "currency", currency: "GBP" });
const plain = contentFormatters("en").number();
const context = (calculate?: TakeHomeContext["calculate"]): TakeHomeContext => ({
  locale: "en",
  format: {
    money: gbp.format,
    number: plain.format,
    percent: (rate) => `${rate}%`,
  },
  data,
  calculate,
});
const draft = (changes: TakeHomeDraft = {}): TakeHomeDraft => ({ ...codec.defaults, ...changes });

describe("UK take-home pay page: defaults and the worked example", () => {
  it("the defaults are the page's worked example, in pounds", () => {
    const page = readFileSync("src/content/tools/take-home-pay-uk/en.md", "utf8");
    const block = /^example:\r?\n((?: {2}.*\r?\n)+)/m.exec(page)?.[1] ?? "";
    const example = Object.fromEntries(
      block
        .trim()
        .split(/\r?\n/)
        .map((line) => line.trim().split(/:\s*/))
        .map(([key = "", value = ""]) => [key, JSON.parse(value)]),
    );
    expect(example).toEqual({ ...DEFAULTS, currency: "GBP" });
    expect(codec.defaults).toEqual(DEFAULTS);
  });

  it("the build-time example states the same figures the calculator shows", () => {
    const result = tool.example.compute({ ...DEFAULTS, currency: "GBP" }) as Record<string, any>;
    expect(result["year"]).toMatchObject({
      gross: 40_000,
      incomeTax: 5_486,
      nationalInsurance: 2_194.4,
      takeHome: 32_319.6,
    });
    expect(result["month"]["takeHome"]).toBe(2_693.29);
    expect(result["taxYear"]).toEqual({
      label: "2026 to 2027",
      from: "6 April 2026",
      to: "5 April 2027",
    });
    // Source dates are British style too, day first.
    expect(result["sources"]["employerRates"]["checked"]).toMatch(/^\d{1,2} [A-Z][a-z]+ \d{4}$/);
    // Band limits as gross pay, as GOV.UK's public pages write them.
    expect(result["england"]["basic"]["upTo"]).toBe(50_270);
    expect(result["england"]["higher"]["upTo"]).toBe(125_140);
    expect(result["scottish"]["starter"]["upTo"]).toBe(16_537);
    expect(result["scottish"]["advanced"]["upTo"]).toBe(125_140);
    expect(result["scotland"]["less"]).toBe(65.07);
  });

  it("refuses an example that is not the calculator's defaults, or not in pounds", () => {
    expect(() => tool.example.compute({ ...DEFAULTS, pay: 30_000, currency: "GBP" })).toThrow(
      'example input "pay" must be the calculator\'s default',
    );
    expect(() => tool.example.compute({ ...DEFAULTS, currency: "USD" })).toThrow("must be GBP");
  });
});

describe("UK take-home pay page: what the server renders", () => {
  it("shows the defaults' result before the model loads, in pounds", () => {
    const outcome = evaluate(draft(), context());
    expect(outcome.kind).toBe("ok");
    if (outcome.kind !== "ok") return;
    expect(outcome.items.map((item) => [item.key, item.value, item.primary])).toEqual([
      ["year", "£32,319.60", true],
      ["month", "£2,693.29", false],
      ["week", "£621.53", false],
    ]);
    expect(outcome.rows.map((row) => row.key)).toEqual([
      "gross",
      "incomeTax",
      "nationalInsurance",
      "takeHome",
    ]);
    expect(outcome.message).toBe(
      "On £40,000.00 a year in England or Northern Ireland, you take home £32,319.60 a year: £2,693.29 a month or £621.53 a week.",
    );
  });

  it("waits for the model on any other input", () => {
    expect(evaluate(draft({ pay: 30_000 }), context()).kind).toBe("pending");
  });

  it("lists every source with the day it was read, and the tax year", () => {
    expect(data.taxYear).toEqual({ label: "2026 to 2027", from: "2026-04-06", to: "2027-04-05" });
    const rules = rulesJson as UkPayrollRules;
    expect(data.sources.map((source) => source.id)).toEqual(Object.keys(rules.sources));
    for (const source of rulesSources(rules)) {
      expect(source.url).toMatch(/^https:\/\/www\.gov\.uk\//);
      expect(source.checked).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    }
  });
});

describe("UK take-home pay page: in the browser", () => {
  it("lists a student loan, a Postgraduate Loan and a pension once chosen", async () => {
    const calculate = await loadUkTakeHome();
    const outcome = evaluate(
      draft({ studentLoan: "plan-2", postgraduateLoan: true, pensionPercent: 5 }),
      context(calculate),
    );
    expect(outcome.kind).toBe("ok");
    if (outcome.kind !== "ok") return;
    expect(outcome.rows.map((row) => [row.key, row.label, row.values.year])).toEqual([
      ["gross", "Gross pay", "£40,000.00"],
      ["incomeTax", "Income Tax", "£5,086.00"],
      ["nationalInsurance", "National Insurance", "£2,194.40"],
      ["studentLoan", "Student loan (Plan 2)", "£955.00"],
      ["postgraduateLoan", "Postgraduate Loan", "£1,140.00"],
      ["pension", "Pension", "£2,000.00"],
      ["takeHome", "Take-home pay", "£28,624.60"],
    ]);
    expect(outcome.notes.map((note) => note.key)).toEqual(["allowance", "pension"]);
  });

  it("makes the entered pay's period the headline", async () => {
    const outcome = evaluate(draft({ pay: 3_000, per: "month" }), context(await loadUkTakeHome()));
    expect(outcome.kind === "ok" && outcome.items.find((item) => item.primary)?.key).toBe("month");
  });

  it("flags empty or out-of-range pay, and deductions above the pay", async () => {
    const calculate = await loadUkTakeHome();
    const empty = evaluate(draft({ pay: null }), context(calculate));
    expect(empty.kind === "invalid" && empty.errors.has("pay")).toBe(true);
    const over = evaluate(draft({ pensionPercent: 100 }), context(calculate));
    expect(over.kind === "invalid" && over.errors.get("pensionPercent")).toBe(
      "Your deductions would be more than your pay. Enter a smaller pension contribution.",
    );
    // An empty pension field is no pension.
    expect(evaluate(draft({ pensionPercent: null }), context(calculate)).kind).toBe("ok");
  });
});

describe("UK take-home pay page: the link", () => {
  it("round-trips every field through the fragment", () => {
    const state = {
      ...DEFAULTS,
      pay: 2_750.5,
      per: "month",
      region: "scotland",
      studentLoan: "plan-4",
      postgraduateLoan: true,
      pensionPercent: 7.5,
      pensionMethod: "relief-at-source",
    } as const;
    const hash = codec.encode(shareState(state));
    expect(hash).toBe("v=1&c=7.5&f=month&g=1&m=relief-at-source&p=2750.5&r=scotland&s=plan-4");
    expect(decodeState(hash)).toEqual({ state, replaced: false });
  });

  it("keeps a default for a value it cannot read, and says so", () => {
    const { state, replaced } = decodeState("#v=1&r=isle-of-man&p=500");
    expect(replaced).toBe(true);
    expect(state["region"]).toBe("england-ni");
    expect(state["pay"]).toBe(500);
  });
});
