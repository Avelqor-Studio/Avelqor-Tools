import { describe, expect, it } from "vitest";
import { calculateMortgage } from "../../lib/finance/mortgage";
import type { EvaluateContext, LoanToolDraft } from "../loan-calculator/loan-tool";
import { example } from "./example";
import { codec, config, FIELD_SPECS, STATE_KEYS } from "./state";

const context: EvaluateContext = {
  currency: "USD",
  firstPaymentDate: "2027-01-01",
  locale: "en",
  format: {
    money: (value) => `$${value.toFixed(2)}`,
    percent: (value) => `${value.toFixed(2)}%`,
    number: (value) => String(value),
    date: (iso) => iso,
  },
};

const draft = (changes: LoanToolDraft = {}): LoanToolDraft => ({ ...codec.defaults, ...changes });

function items(changes: LoanToolDraft = {}) {
  const outcome = config.evaluate(draft(changes), context);
  if (!outcome.ok) throw new Error([...outcome.errors.values()].join("; "));
  return new Map(outcome.items.map((item) => [item.key, item]));
}

function errors(changes: LoanToolDraft) {
  const outcome = config.evaluate(draft(changes), context);
  if (outcome.ok) throw new Error("expected errors");
  return outcome.errors;
}

describe("mortgage state", () => {
  it("has a fragment key and a field for every input but the currency", () => {
    expect(Object.keys(STATE_KEYS).sort()).toEqual(Object.keys(codec.defaults).sort());
    expect(FIELD_SPECS.map((spec) => spec.key).sort()).toEqual(
      Object.keys(codec.defaults)
        .filter((key) => key !== "currency")
        .sort(),
    );
  });

  it("round-trips a share link", () => {
    const state = {
      ...codec.defaults,
      homePrice: 425_000.5,
      downPayment: 85_000,
      downPaymentMode: "amount" as const,
      termYears: 30,
      propertyTax: 210.25,
      firstPaymentDate: "2027-03-31",
      currency: "CAD" as const,
    };
    expect(codec.decode(codec.encode(state)).state).toEqual(state);
    expect(codec.encode(codec.defaults)).toBe("");
  });

  it("shows the total monthly payment first, with costs apart from principal and interest", () => {
    const shown = items({ propertyTax: 250, homeInsurance: 80.5, otherCosts: 120.25 });
    expect([...shown.keys()].slice(0, 3)).toEqual([
      "totalMonthlyPayment",
      "payment",
      "monthlyCosts",
    ]);
    expect(shown.get("totalMonthlyPayment")).toMatchObject({ value: "$1997.08", primary: true });
    expect(shown.get("payment")?.value).toBe("$1546.33");
    expect(shown.get("monthlyCosts")?.value).toBe("$450.75");
    expect(shown.get("loanAmount")?.note).toBe("80.00% of the home price (loan-to-value).");
    expect(shown.get("downPayment")?.value).toBe("$60000.00");
    expect(shown.has("interestSaved")).toBe(false);
  });

  it("adds the savings of an extra payment", () => {
    const shown = items({ extraPayment: 200 });
    expect(shown.get("periodsSaved")?.value).toBe("67");
    expect(shown.get("interestSaved")?.value).toBe("$57016.70");
    expect(shown.get("totalMonthlyPayment")?.note).toContain("Plus $200.00 extra each month.");
  });

  it("puts each error on its field with specific wording", () => {
    expect(errors({ downPayment: 100 }).get("downPayment")).toBe(
      "The down payment leaves too little to borrow. Make it smaller than the home price.",
    );
    expect(errors({ termYears: 45 }).get("termYears")).toBe(
      "Enter a whole number of years from 1 to 40.",
    );
    expect(errors({ homePrice: null }).get("homePrice")).toBe("Enter a number.");
    expect(errors({ downPayment: 120 }).get("downPayment")).toBe("Enter a number from 0 to 100.");
    // The shell resolves the date; a bad one is reported on the date field.
    const outcome = config.evaluate(draft(), { ...context, firstPaymentDate: "2027-02-30" });
    expect(outcome.ok ? null : outcome.errors.get("firstPaymentDate")).toBe(
      "Enter a real date, or leave it empty.",
    );
  });

  it("shows an error, never throws, for a loan below the engine's minimum (#c=KWD&h=10&q=9.995&m=amount)", () => {
    const outcome = config.evaluate(
      draft({ homePrice: 10, downPayment: 9.995, downPaymentMode: "amount" }),
      { ...context, currency: "KWD" },
    );
    expect(outcome.ok ? null : outcome.errors.get("downPayment")).toBe(
      "The down payment leaves too little to borrow. Make it smaller than the home price.",
    );
  });

  it("shows an error, never throws, for a zero loan in a currency without decimals", () => {
    for (const changes of [
      { homePrice: 40_000_000, downPayment: 100, downPaymentMode: "percent" },
      { homePrice: 40_000_000, downPayment: 40_000_000, downPaymentMode: "amount" },
    ]) {
      const outcome = config.evaluate(draft(changes), { ...context, currency: "JPY" });
      expect(outcome.ok ? null : outcome.errors.get("downPayment")).toBe(
        "The down payment leaves too little to borrow. Make it smaller than the home price.",
      );
    }
  });

  it("uses the shared schedule with the extra column and its own file name", () => {
    expect(config.schedule.file).toBe("mortgage-schedule.csv");
    expect(config.schedule.columns).toContain("extra");
  });
});

describe("mortgage example", () => {
  const inputs = {
    homePrice: 300_000,
    downPayment: 20,
    downPaymentMode: "percent",
    annualRate: 6,
    termYears: 25,
    firstPaymentDate: "2027-01-01",
    currency: "USD",
  };

  it("returns the loan figures and the mortgage amounts, without the schedule", () => {
    const result = example.compute(inputs) as Record<string, unknown>;
    const { loan, ...amounts } = calculateMortgage({
      ...inputs,
      downPaymentMode: "percent",
      propertyTax: 0,
      homeInsurance: 0,
      otherCosts: 0,
      extraPayment: 0,
    });
    const { schedule: _schedule, ...figures } = loan;
    expect(result).toEqual({ ...figures, ...amounts });
    expect(result).not.toHaveProperty("schedule");
  });

  it("refuses another currency, a down payment amount and unknown keys", () => {
    expect(() => example.compute({ ...inputs, currency: "EUR" })).toThrow('"currency" must be USD');
    expect(() => example.compute({ ...inputs, downPaymentMode: "amount" })).toThrow(
      '"downPaymentMode" must be one of percent',
    );
    expect(() => example.compute({ ...inputs, pmi: 1 })).toThrow('"pmi" is not a mortgage');
  });

  it("formats money in US dollars and rates as a unit", () => {
    expect(example.formats?.["result.totalMonthlyPayment"]).toMatchObject({ currency: "USD" });
    expect(example.formats?.["example.downPayment"]).toMatchObject({ style: "unit" });
  });
});
