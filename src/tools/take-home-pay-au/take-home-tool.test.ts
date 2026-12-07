import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import rulesJson from "../../data/payroll/au.json";
import type { AuPayrollRules } from "../../data/payroll/au-schema";
import { contentFormatters } from "../../i18n";
import { loadAuTakeHome } from "../../lib/payroll/load-au";
import { islandData } from "./island-data";
import {
  audFormat,
  codec,
  DEFAULTS,
  decodeState,
  evaluate,
  longDate,
  shareState,
  type TakeHomeContext,
  type TakeHomeDraft,
} from "./take-home-tool";
import tool from "./tool";

const PAGE = readFileSync("src/content/tools/take-home-pay-au/en.md", "utf8");
const rules = rulesJson as AuPayrollRules;
const data = islandData();
const plain = contentFormatters("en").number();
const context = (calculate?: TakeHomeContext["calculate"]): TakeHomeContext => ({
  locale: "en",
  format: {
    money: audFormat(),
    number: plain.format,
    percent: (rate) => `${rate}%`,
  },
  data,
  calculate,
});
const draft = (changes: TakeHomeDraft = {}): TakeHomeDraft => ({ ...codec.defaults, ...changes });

// Expected figures below are worked out by hand from the 2026–27 rates (test inputs): on $80,000,
// tax is $4,020 + 30% of $35,000 = $14,520, the Medicare levy 2% = $1,600, super 12% = $9,600.

describe("Australian take-home pay page: defaults and the worked example", () => {
  it("the defaults are the page's worked example, in Australian dollars", () => {
    const block = /^example:\r?\n((?: {2}.*\r?\n)+)/m.exec(PAGE)?.[1] ?? "";
    const example = Object.fromEntries(
      block
        .trim()
        .split(/\r?\n/)
        .map((line) => line.trim().split(/:\s*/))
        .map(([key = "", value = ""]) => [key, JSON.parse(value)]),
    );
    expect(example).toEqual({ ...DEFAULTS, currency: "AUD" });
    expect(codec.defaults).toEqual(DEFAULTS);
  });

  it("the build-time example states the same figures the calculator shows", () => {
    const result = tool.example.compute({ ...DEFAULTS, currency: "AUD" }) as Record<string, any>;
    expect(result["year"]).toMatchObject({
      gross: 80_000,
      incomeTax: 14_520,
      medicareLevy: 1_600,
      studyLoan: 0,
      salarySacrifice: 0,
      takeHome: 63_880,
    });
    expect(result["month"]["takeHome"]).toBe(5_323.34);
    expect(result["fortnight"]["takeHome"]).toBe(2_456.92);
    expect(result["week"]["takeHome"]).toBe(1_228.46);
    expect(result["super"]).toEqual({ rate: 12, amount: 9_600, base: 270_830, cap: 32_500 });
    // Australian dates, day first.
    expect(result["incomeYear"]).toEqual({
      label: "2026–27",
      from: "1 July 2026",
      to: "30 June 2027",
    });
    expect(result["sources"]["residentRates"]["checked"]).toMatch(/^\d{1,2} [A-Z][a-z]+ \d{4}$/);
    // $80,000 of repayment income: 15% of the $10,472 over $69,528.
    expect(result["loans"]).toMatchObject({ repayment: 1_570.8, takeHome: 62_309.2 });
    // $5,000 sacrificed: tax on $75,000 is $4,020 + 30% of $30,000 = $13,020, levy $1,500, so
    // $1,600 less than the $14,520 and $1,600 on $80,000; take-home falls by $5,000 - $1,600.
    expect(result["sacrifice"]).toEqual({
      amount: 5_000,
      taxable: 75_000,
      saved: 1_600,
      cost: 3_400,
    });
    expect(result["medicare"]).toEqual({
      rate: 2,
      none: 28_011,
      below: 35_013,
      publishedFor: "2025–26",
    });
    expect(result["studyLoan"]).toBe("None");
  });

  it("refuses an example that is not the calculator's defaults, or not in Australian dollars", () => {
    expect(() => tool.example.compute({ ...DEFAULTS, pay: 60_000, currency: "AUD" })).toThrow(
      'example input "pay" must be the calculator\'s default',
    );
    expect(() => tool.example.compute({ ...DEFAULTS, currency: "USD" })).toThrow("must be AUD");
  });

  it("writes Australian dollars as A$ and dates the Australian way", () => {
    expect(audFormat()(80_000)).toBe("A$80,000.00");
    expect(audFormat(0)(80_000)).toBe("A$80,000");
    expect(longDate("2026-07-01", "en")).toBe("1 July 2026");
  });
});

describe("Australian take-home pay page: what the server renders", () => {
  it("shows the defaults' result before the model loads, in Australian dollars", () => {
    const outcome = evaluate(draft(), context());
    expect(outcome.kind).toBe("ok");
    if (outcome.kind !== "ok") return;
    expect(outcome.items.map((item) => [item.key, item.value, item.primary])).toEqual([
      ["year", "A$63,880.00", true],
      ["month", "A$5,323.34", false],
      ["fortnight", "A$2,456.92", false],
      ["week", "A$1,228.46", false],
    ]);
    expect(outcome.rows.map((row) => [row.key, row.values.fortnight])).toEqual([
      ["gross", "A$3,076.92"],
      ["incomeTax", "A$558.46"],
      ["medicareLevy", "A$61.54"],
      ["takeHome", "A$2,456.92"],
    ]);
    expect(outcome.notes.map((note) => note.key)).toEqual(["tax", "super"]);
    expect(outcome.message).toBe(
      "On A$80,000.00 a year, you take home A$63,880.00 a year: A$5,323.34 a month, A$2,456.92 a fortnight or A$1,228.46 a week.",
    );
  });

  it("waits for the model on any other input", () => {
    expect(evaluate(draft({ pay: 60_000 }), context()).kind).toBe("pending");
  });

  it("lists every source with the day it was read, and the income year", () => {
    expect(data.incomeYear).toEqual({ label: "2026–27", from: "2026-07-01", to: "2027-06-30" });
    expect(data.sources.map((source) => source.id)).toEqual(Object.keys(rules.sources));
    for (const source of data.sources) {
      expect(source.url).toMatch(/^https:\/\/www\.ato\.gov\.au\//);
      expect(source.checked).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    }
  });

  it("the page's Sources section links every source and nothing else", () => {
    const sources = PAGE.slice(PAGE.indexOf("## Sources"));
    const linked = [...sources.matchAll(/\]\((https:\/\/[^)]+)\)/g)].map((m) => m[1]);
    expect(linked).toEqual(data.sources.map((source) => source.url));
  });
});

describe("Australian take-home pay page: in the browser", () => {
  it("applies the low income tax offset and flags the Medicare reduction on a low income", async () => {
    // $30,000: tax 15% of $11,800 = $1,770, less the $700 offset; levy 2% = $600.
    const outcome = evaluate(draft({ pay: 30_000 }), context(await loadAuTakeHome()));
    expect(outcome.kind).toBe("ok");
    if (outcome.kind !== "ok") return;
    expect(outcome.rows.map((row) => [row.key, row.values.year])).toEqual([
      ["gross", "A$30,000.00"],
      ["incomeTax", "A$1,070.00"],
      ["medicareLevy", "A$600.00"],
      ["takeHome", "A$28,330.00"],
    ]);
    expect(outcome.notes.map((note) => note.key)).toEqual(["tax", "medicare", "super"]);
    expect(outcome.notes[0]?.text).toContain("less a low income tax offset of A$700.00");
    expect(outcome.notes[1]?.text).toContain("A$28,011.00");
  });

  it("says the offset stops at no tax, and leaves it out when there is no tax to reduce", async () => {
    const calculate = await loadAuTakeHome();
    // $20,000: tax 15% of $1,800 = $270, and the $700 offset takes it to nothing.
    const nil = evaluate(draft({ pay: 20_000 }), context(calculate));
    expect(nil.kind === "ok" && nil.notes[0]?.text).toBe(
      "Taxable income: A$20,000.00. Income tax on it is A$270.00. Your low income tax offset of A$700.00 covers all of it, so your income tax is A$0.00. The offset cannot take tax below zero, and the unused part is not refunded.",
    );
    // $15,000 is under the tax-free threshold: no tax before the offset.
    const free = evaluate(draft({ pay: 15_000 }), context(calculate));
    expect(free.kind === "ok" && free.notes[0]?.text).toBe(
      "Taxable income: A$15,000.00. Income tax on it is A$0.00.",
    );
  });

  it("lists a study loan and a salary sacrifice once chosen", async () => {
    const outcome = evaluate(
      draft({ studyLoan: true, salarySacrifice: 5_000 }),
      context(await loadAuTakeHome()),
    );
    expect(outcome.kind).toBe("ok");
    if (outcome.kind !== "ok") return;
    // Repayment income $80,000 (taxable $75,000 plus the sacrifice): $1,570.80.
    expect(outcome.rows.map((row) => [row.key, row.label, row.values.year])).toEqual([
      ["gross", "Gross pay", "A$80,000.00"],
      ["incomeTax", "Income tax", "A$13,020.00"],
      ["medicareLevy", "Medicare levy", "A$1,500.00"],
      ["studyLoan", "Study loan repayment", "A$1,570.80"],
      ["salarySacrifice", "Salary sacrifice to super", "A$5,000.00"],
      ["takeHome", "Take-home pay", "A$58,909.20"],
    ]);
    expect(outcome.notes.map((note) => note.key)).toEqual(["tax", "sacrifice", "super"]);
  });

  it("makes the entered pay's period the headline", async () => {
    const outcome = evaluate(
      draft({ pay: 3_000, per: "fortnight" }),
      context(await loadAuTakeHome()),
    );
    expect(outcome.kind === "ok" && outcome.items.find((item) => item.primary)?.key).toBe(
      "fortnight",
    );
  });

  it("notes the maximum contribution base and the concessional cap when passed", async () => {
    const calculate = await loadAuTakeHome();
    const high = evaluate(draft({ pay: 300_000 }), context(calculate));
    // $300,000: 12% of the $270,830 base is $32,499.60, not 12% of the pay.
    expect(high.kind === "ok" && high.notes.find((note) => note.key === "super")?.text).toBe(
      "Your employer must pay at least A$32,499.60 a year of super guarantee into your super fund: 12% of your qualifying earnings up to the maximum contribution base of A$270,830.00. Once your qualifying earnings for the year reach that base, your employer can stop paying the super guarantee for the year. It is paid on top of your pay, so it is not in your take-home pay.",
    );
    const below = evaluate(draft({ pay: 80_000 }), context(calculate));
    expect(below.kind === "ok" && below.notes.find((note) => note.key === "super")?.text).toContain(
      "12% of the pay you entered",
    );
    // $250,000: super 12% = $30,000, plus $5,000 sacrificed, is over the $32,500 cap.
    const over = evaluate(draft({ pay: 250_000, salarySacrifice: 5_000 }), context(calculate));
    expect(over.kind === "ok" && over.notes.map((note) => note.key)).toContain("cap");
  });

  it("flags empty or out-of-range pay, a sacrifice above the pay, and deductions above it", async () => {
    const calculate = await loadAuTakeHome();
    const empty = evaluate(draft({ pay: null }), context(calculate));
    expect(empty.kind === "invalid" && empty.errors.has("pay")).toBe(true);
    const sacrifice = evaluate(draft({ salarySacrifice: 90_000 }), context(calculate));
    expect(sacrifice.kind === "invalid" && sacrifice.errors.get("salarySacrifice")).toBe(
      "Enter a salary sacrifice up to the amount of your pay.",
    );
    // All pay sacrificed: no tax, but the loan repayment is on $80,000 of repayment income.
    const all = evaluate(draft({ salarySacrifice: 80_000, studyLoan: true }), context(calculate));
    expect(all.kind === "invalid" && all.errors.get("salarySacrifice")).toBe(
      "Your deductions would be more than your pay. Enter a smaller salary sacrifice.",
    );
    // An empty salary sacrifice field is none.
    expect(evaluate(draft({ salarySacrifice: null }), context(calculate)).kind).toBe("ok");
  });
});

describe("Australian take-home pay page: the link", () => {
  it("round-trips every field through the fragment", () => {
    const state = {
      ...DEFAULTS,
      pay: 3_250.5,
      per: "fortnight",
      studyLoan: true,
      salarySacrifice: 150,
    } as const;
    const hash = codec.encode(shareState(state));
    expect(hash).toBe("v=1&f=fortnight&l=1&p=3250.5&s=150");
    expect(decodeState(hash)).toEqual({ state, replaced: false });
  });

  it("keeps a default for a value it cannot read, and says so", () => {
    const { state, replaced } = decodeState("#v=1&f=quarter&p=500");
    expect(replaced).toBe(true);
    expect(state["per"]).toBe("year");
    expect(state["pay"]).toBe(500);
  });
});
