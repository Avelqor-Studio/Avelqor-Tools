import { CURRENCY_CODES, calculateLoan, type Frequency, isCurrencyCode } from "../../lib/finance";
import type { ExampleInputs, ToolExample } from "../types";
import { FREQUENCIES } from "./state";

// The worked example: the page shows the headline figures of one frontmatter
// `example`, so no number in the copy is typed by hand. Without `extraPayment` the
// saved figures are 0.

const KEYS = [
  "principal",
  "annualRate",
  "years",
  "months",
  "frequency",
  "extraPayment",
  "firstPaymentDate",
  "currency",
] as const;

function numberInput(inputs: ExampleInputs, key: (typeof KEYS)[number], fallback?: number): number {
  const value = inputs[key] ?? fallback;
  if (typeof value !== "number") throw new Error(`example input "${key}" must be a number`);
  return value;
}

function textInput(inputs: ExampleInputs, key: (typeof KEYS)[number]): string {
  const value = inputs[key];
  if (typeof value !== "string") throw new Error(`example input "${key}" must be text`);
  return value;
}

// Amounts are written in the example's own `currency` input (exampleResolver); USD stands in here.
const currency: Intl.NumberFormatOptions = { style: "currency", currency: "USD" };
// Rates are in percent units (6 means 6 %), so "unit" and not "percent", which would print 600 %.
const percent: Intl.NumberFormatOptions = {
  style: "unit",
  unit: "percent",
  maximumFractionDigits: 3,
};

export const example: ToolExample = {
  compute: (inputs) => {
    for (const key of Object.keys(inputs)) {
      if (!(KEYS as readonly string[]).includes(key)) {
        throw new Error(`example input "${key}" is not a loan calculator input`);
      }
    }
    const frequency = textInput(inputs, "frequency");
    if (!(FREQUENCIES as readonly string[]).includes(frequency)) {
      throw new Error(`example input "frequency" must be one of ${FREQUENCIES.join(", ")}`);
    }
    const code = textInput(inputs, "currency");
    if (!isCurrencyCode(code)) {
      throw new Error(`example input "currency" must be one of ${CURRENCY_CODES.join(", ")}`);
    }
    const { schedule: _schedule, ...figures } = calculateLoan({
      principal: numberInput(inputs, "principal"),
      annualRate: numberInput(inputs, "annualRate"),
      termMonths: numberInput(inputs, "years") * 12 + numberInput(inputs, "months", 0),
      frequency: frequency as Frequency,
      currency: code,
      extraPayment: numberInput(inputs, "extraPayment", 0),
      firstPaymentDate: textInput(inputs, "firstPaymentDate"),
    });
    return figures;
  },
  // The island formats with the same options, its currency replaced by the user's choice.
  formats: {
    "example.principal": currency,
    "example.extraPayment": currency,
    "example.annualRate": percent,
    "result.payment": currency,
    "result.finalPayment": currency,
    "result.totalInterest": currency,
    "result.totalPaid": currency,
    "result.interestSaved": currency,
  },
  choices: { "example.frequency": "ln.frequency" },
};
