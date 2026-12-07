import { calculateMortgage } from "../../lib/finance/mortgage";
import { exampleReader } from "../loan-calculator/example-inputs";
import type { ToolExample } from "../types";

// The worked example: the page shows the figures of the frontmatter `example`,
// so no number in the copy is typed by hand. The example is in US dollars: amounts are
// formatted in EXAMPLE_CURRENCY, and an example in another currency is refused.

const EXAMPLE_CURRENCY = "USD";

const KEYS = [
  "homePrice",
  "downPayment",
  "downPaymentMode",
  "annualRate",
  "termYears",
  "propertyTax",
  "homeInsurance",
  "otherCosts",
  "extraPayment",
  "firstPaymentDate",
  "currency",
] as const;

const money: Intl.NumberFormatOptions = { style: "currency", currency: EXAMPLE_CURRENCY };
// Percent units (6 means 6 %), so "unit" and not "percent", which would print 600 %.
const percent: Intl.NumberFormatOptions = {
  style: "unit",
  unit: "percent",
  maximumFractionDigits: 3,
};

export const example: ToolExample = {
  compute: (inputs) => {
    const read = exampleReader(inputs, KEYS, "mortgage calculator", EXAMPLE_CURRENCY);
    const { loan, ...amounts } = calculateMortgage({
      homePrice: read.number("homePrice"),
      downPayment: read.number("downPayment"),
      // Formatted as a percentage below, so the example enters the down payment as one.
      downPaymentMode: read.choice("downPaymentMode", ["percent"] as const),
      annualRate: read.number("annualRate"),
      termYears: read.number("termYears"),
      propertyTax: read.number("propertyTax", 0),
      homeInsurance: read.number("homeInsurance", 0),
      otherCosts: read.number("otherCosts", 0),
      extraPayment: read.number("extraPayment", 0),
      firstPaymentDate: read.text("firstPaymentDate"),
      currency: read.currency(),
    });
    const { schedule: _schedule, ...figures } = loan;
    return { ...figures, ...amounts };
  },
  formats: {
    "example.homePrice": money,
    "example.propertyTax": money,
    "example.homeInsurance": money,
    "example.otherCosts": money,
    "example.extraPayment": money,
    "example.annualRate": percent,
    "example.downPayment": percent,
    "result.payment": money,
    "result.finalPayment": money,
    "result.totalInterest": money,
    "result.totalPaid": money,
    "result.interestSaved": money,
    "result.downPayment": money,
    "result.loanAmount": money,
    "result.monthlyCosts": money,
    "result.totalMonthlyPayment": money,
    "result.downPaymentPercent": percent,
    "result.loanToValue": percent,
  },
};
