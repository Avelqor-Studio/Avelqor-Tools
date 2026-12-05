import { describe, expect, it } from "vitest";
import { calculatePersonalLoan } from "../../lib/finance/personal-loan";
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

const base = { amount: 10_000, annualRate: 12, termMonths: 36 };

describe("personal loan state", () => {
  it("has a fragment key and a field for every input but the currency", () => {
    expect(Object.keys(STATE_KEYS).sort()).toEqual(Object.keys(codec.defaults).sort());
    expect(FIELD_SPECS.map((spec) => spec.key).sort()).toEqual(
      Object.keys(codec.defaults)
        .filter((key) => key !== "currency")
        .sort(),
    );
  });

  it("starts with no fee and round-trips a share link", () => {
    expect(codec.defaults.fee).toBe(0);
    const state = {
      ...codec.defaults,
      amount: 7_777.777,
      fee: 1.5,
      feeTreatment: "added" as const,
      termMonths: 48,
      currency: "KWD" as const,
    };
    expect(codec.decode(codec.encode(state)).state).toEqual(state);
  });

  it("shows the rates with the fee only when there is a fee", () => {
    expect(items(base).has("annualRateWithFee")).toBe(false);
    expect(items(base).has("effectiveAnnualRate")).toBe(false);
    const shown = items({ ...base, fee: 5 });
    expect(shown.get("payment")).toMatchObject({ value: "$332.15", primary: true });
    expect(shown.get("fee")).toMatchObject({
      value: "$500.00",
      note: "Taken from the money you receive.",
    });
    expect(shown.get("amountReceived")?.value).toBe("$9500.00");
    expect(shown.get("totalCost")?.value).toBe("$2457.10");
    expect(shown.get("annualRateWithFee")?.value).toBe("15.61%");
    expect(shown.get("effectiveAnnualRate")?.value).toBe("16.77%");
  });

  it("adds a financed fee to the amount borrowed", () => {
    const shown = items({ ...base, fee: 500, feeMode: "amount", feeTreatment: "added" });
    expect(shown.get("amountBorrowed")?.value).toBe("$10500.00");
    expect(shown.get("amountReceived")?.value).toBe("$10000.00");
    expect(shown.get("fee")?.note).toBe("Added to the loan, so it is charged interest too.");
    expect(shown.get("annualRateWithFee")?.value).toBe("15.43%");
  });

  it("puts each error on its field with specific wording", () => {
    expect(errors({ ...base, fee: 100 }).get("fee")).toBe(
      "A fee taken from the money you receive must be less than the loan amount.",
    );
    expect(errors({ ...base, fee: 101 }).get("fee")).toBe("Enter a number from 0 to 100.");
    expect(errors({ ...base, termMonths: 0 }).get("termMonths")).toBe(
      "Enter a whole number of months from 1 to 240.",
    );
    expect(errors({ ...base, annualRate: null }).get("annualRate")).toBe("Enter a number.");
  });

  it("leaves the extra column out of its schedule", () => {
    expect(config.schedule.file).toBe("personal-loan-schedule.csv");
    expect(config.schedule.columns).not.toContain("extra");
  });
});

describe("personal loan example", () => {
  const inputs = {
    amount: 15_000,
    annualRate: 8.9,
    termMonths: 48,
    fee: 3,
    feeMode: "percent",
    feeTreatment: "deducted",
    firstPaymentDate: "2027-01-05",
    currency: "GBP",
  };

  it("returns the loan figures and the fee figures, without the schedule", () => {
    const { loan, ...amounts } = calculatePersonalLoan({
      ...inputs,
      feeMode: "percent",
      feeTreatment: "deducted",
    });
    const { schedule: _schedule, ...figures } = loan;
    expect(example.compute(inputs)).toEqual({ ...figures, ...amounts });
    expect(amounts.fee).toBe(450);
  });

  it("refuses another currency, a fee amount and unknown keys", () => {
    expect(() => example.compute({ ...inputs, currency: "USD" })).toThrow('"currency" must be GBP');
    expect(() => example.compute({ ...inputs, feeMode: "amount" })).toThrow('"feeMode"');
    expect(() => example.compute({ ...inputs, apr: 14 })).toThrow('"apr" is not a personal loan');
  });

  it("formats the rates with the fee to two decimals, as the island does", () => {
    expect(example.formats?.["result.annualRateWithFee"]).toMatchObject({
      maximumFractionDigits: 2,
    });
  });
});
