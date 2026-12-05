import type { ExampleInputs, ToolExample } from "../types";
import { COMPOUNDING, type Compounding, calculate, type Input, TIMINGS } from "./logic";
import { CURRENCIES } from "./state";

// The worked examples. The page shows three from one frontmatter `example`: the
// main scenario, and `result.compare`, the same inputs run through other options, so no number in
// the copy is typed by hand: a lump sum with no contributions, the other compounding
// frequencies, and contributions paid at the start of the month. Amounts are written in the
// example's optional `currency` input, one of the calculator's currencies (SAR in Arabic;
// exampleResolver), and in USD without one, as the English page is.

const KEYS: readonly (keyof Input | "currency")[] = [
  "initialDeposit",
  "monthlyContribution",
  "annualRate",
  "compounding",
  "years",
  "months",
  "timing",
  "contributionIncrease",
  "currency",
];

function numberInput(inputs: ExampleInputs, key: keyof Input, fallback?: number): number {
  const value = inputs[key] ?? fallback;
  if (typeof value !== "number") throw new Error(`example input "${key}" must be a number`);
  return value;
}

function choiceInput<T extends string>(
  inputs: ExampleInputs,
  key: (typeof KEYS)[number],
  choices: readonly T[],
): T {
  const value = inputs[key];
  if (typeof value !== "string" || !(choices as readonly string[]).includes(value)) {
    throw new Error(`example input "${key}" must be one of ${choices.join(", ")}`);
  }
  return value as T;
}

/** The three headline figures of a variant run, the only numbers the copy refers to. */
function headline(input: Input) {
  const { finalBalance, totalContributions, totalInterest } = calculate(input);
  return { finalBalance, totalContributions, totalInterest };
}

const COMPARE = ["lumpSum", "annually", "quarterly", "daily", "startOfMonth"] as const;
const SUMMARY = ["finalBalance", "totalContributions", "totalInterest"] as const;

const currency: Intl.NumberFormatOptions = { style: "currency", currency: "USD" };
// Rates are in percent units (5 means 5 %), so "unit" and not "percent", which would print 500 %.
const percent: Intl.NumberFormatOptions = {
  style: "unit",
  unit: "percent",
  maximumFractionDigits: 3,
};

export const example: ToolExample = {
  compute: (inputs) => {
    for (const key of Object.keys(inputs)) {
      if (!(KEYS as readonly string[]).includes(key)) {
        throw new Error(`example input "${key}" is not a compound interest input`);
      }
    }
    // Optional: the page's amounts are written in it (exampleResolver), USD without one.
    if (inputs["currency"] !== undefined) choiceInput(inputs, "currency", CURRENCIES);
    const input: Input = {
      initialDeposit: numberInput(inputs, "initialDeposit"),
      monthlyContribution: numberInput(inputs, "monthlyContribution"),
      annualRate: numberInput(inputs, "annualRate"),
      compounding: choiceInput(inputs, "compounding", Object.keys(COMPOUNDING) as Compounding[]),
      years: numberInput(inputs, "years"),
      months: numberInput(inputs, "months", 0),
      timing: choiceInput(inputs, "timing", TIMINGS),
      contributionIncrease: numberInput(inputs, "contributionIncrease", 0),
    };
    return {
      ...calculate(input),
      compare: {
        lumpSum: headline({
          ...input,
          monthlyContribution: 0,
          contributionIncrease: 0,
          compounding: "annually",
        }),
        annually: headline({ ...input, compounding: "annually" }),
        quarterly: headline({ ...input, compounding: "quarterly" }),
        daily: headline({ ...input, compounding: "daily" }),
        startOfMonth: headline({ ...input, timing: "start" }),
      },
    };
  },
  // The island formats with the same options, its currency replaced by the user's choice.
  formats: {
    "example.initialDeposit": currency,
    "example.monthlyContribution": currency,
    "example.annualRate": percent,
    "example.contributionIncrease": percent,
    "result.finalBalance": currency,
    "result.totalContributions": currency,
    "result.totalInterest": currency,
    ...Object.fromEntries(
      COMPARE.flatMap((name) => SUMMARY.map((key) => [`result.compare.${name}.${key}`, currency])),
    ),
  },
};
