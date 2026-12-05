import { describe, expect, it } from "vitest";
import { calculateCarLoan } from "../../lib/finance/car-loan";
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

describe("car loan state", () => {
  it("has a fragment key and a field for every input but the currency", () => {
    expect(Object.keys(STATE_KEYS).sort()).toEqual(Object.keys(codec.defaults).sort());
    expect(FIELD_SPECS.map((spec) => spec.key).sort()).toEqual(
      Object.keys(codec.defaults)
        .filter((key) => key !== "currency")
        .sort(),
    );
  });

  it("starts with no sales tax and round-trips a share link", () => {
    expect(codec.defaults.salesTaxRate).toBe(0);
    const state = {
      ...codec.defaults,
      vehiclePrice: 41_250,
      tradeIn: 7_500.5,
      salesTaxRate: 8.875,
      taxBase: "afterTradeIn" as const,
      termMonths: 72,
      currency: "AUD" as const,
    };
    expect(codec.decode(codec.encode(state)).state).toEqual(state);
  });

  it("shows the payment first, then the amount financed and the tax", () => {
    const shown = items({
      vehiclePrice: 30_000,
      downPayment: 3_000,
      tradeIn: 5_000,
      salesTaxRate: 8,
      taxBase: "afterTradeIn",
    });
    expect([...shown.keys()]).toEqual([
      "payment",
      "amountFinanced",
      "salesTax",
      "totalInterest",
      "totalPaid",
      "totalCost",
      "payoffDate",
      "periods",
    ]);
    expect(shown.get("payment")).toMatchObject({ value: "$475.23", primary: true });
    expect(shown.get("amountFinanced")?.value).toBe("$24000.00");
    expect(shown.get("salesTax")?.value).toBe("$2000.00");
    expect(shown.get("totalCost")?.value).toBe("$36513.73");
  });

  it("puts each error on its field with specific wording", () => {
    expect(errors({ downPayment: 30_000 }).get("downPayment")).toBe(
      "The down payment and trade-in leave too little to finance. Make them smaller than the price plus tax.",
    );
    expect(errors({ termMonths: 121 }).get("termMonths")).toBe(
      "Enter a whole number of months from 1 to 120.",
    );
    expect(
      errors({ vehiclePrice: 10_000_000_000, downPayment: 0, salesTaxRate: 5 }).get("vehiclePrice"),
    ).toBe("The amount financed would be over 10000000000.");
  });

  it("shows an error, never throws, for a loan below the engine's minimum", () => {
    const outcome = config.evaluate(
      draft({ vehiclePrice: 20, downPayment: 19.995, tradeIn: 0, salesTaxRate: 0 }),
      { ...context, currency: "BHD" },
    );
    expect(outcome.ok ? null : outcome.errors.get("downPayment")).toBe(
      "The down payment and trade-in leave too little to finance. Make them smaller than the price plus tax.",
    );
  });

  it("shows an error, never throws, for a zero loan in a currency without decimals", () => {
    const outcome = config.evaluate(
      draft({
        vehiclePrice: 3_000_000,
        downPayment: 2_500_000,
        tradeIn: 800_000,
        salesTaxRate: 10,
        taxBase: "price",
      }),
      { ...context, currency: "JPY" },
    );
    expect(outcome.ok ? null : outcome.errors.get("downPayment")).toBe(
      "The down payment and trade-in leave too little to finance. Make them smaller than the price plus tax.",
    );
  });

  it("leaves the extra column out of its schedule", () => {
    expect(config.schedule.file).toBe("car-loan-schedule.csv");
    expect(config.schedule.columns).not.toContain("extra");
  });
});

describe("car loan example", () => {
  const inputs = {
    vehiclePrice: 32_000,
    downPayment: 4_000,
    tradeIn: 6_000,
    salesTaxRate: 6.5,
    taxBase: "afterTradeIn",
    annualRate: 7.5,
    termMonths: 60,
    firstPaymentDate: "2027-01-15",
    currency: "USD",
  };

  it("returns the loan figures and the car amounts, without the schedule", () => {
    const { loan, ...amounts } = calculateCarLoan({ ...inputs, taxBase: "afterTradeIn" });
    const { schedule: _schedule, ...figures } = loan;
    expect(example.compute(inputs)).toEqual({ ...figures, ...amounts });
    expect(amounts.salesTax).toBe(1_690);
    expect(amounts.amountFinanced).toBe(23_690);
  });

  it("refuses another currency, an unknown tax base and unknown keys", () => {
    expect(() => example.compute({ ...inputs, currency: "EUR" })).toThrow('"currency" must be USD');
    expect(() => example.compute({ ...inputs, taxBase: "net" })).toThrow(
      '"taxBase" must be one of',
    );
    expect(() => example.compute({ ...inputs, fees: 1 })).toThrow('"fees" is not a car loan');
  });
});
