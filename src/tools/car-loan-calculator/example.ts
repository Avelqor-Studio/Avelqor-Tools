import { calculateCarLoan, TAX_BASES } from "../../lib/finance/car-loan";
import { exampleReader } from "../loan-calculator/example-inputs";
import type { ToolExample } from "../types";

// The worked example: the page shows the figures of the frontmatter `example`,
// so no number in the copy is typed by hand. Amounts are formatted in
// EXAMPLE_CURRENCY, and an example in another currency is refused.

const EXAMPLE_CURRENCY = "USD";

const KEYS = [
  "vehiclePrice",
  "downPayment",
  "tradeIn",
  "salesTaxRate",
  "taxBase",
  "annualRate",
  "termMonths",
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
    const read = exampleReader(inputs, KEYS, "car loan calculator", EXAMPLE_CURRENCY);
    const { loan, ...amounts } = calculateCarLoan({
      vehiclePrice: read.number("vehiclePrice"),
      downPayment: read.number("downPayment", 0),
      tradeIn: read.number("tradeIn", 0),
      salesTaxRate: read.number("salesTaxRate", 0),
      taxBase: read.choice("taxBase", TAX_BASES),
      annualRate: read.number("annualRate"),
      termMonths: read.number("termMonths"),
      firstPaymentDate: read.text("firstPaymentDate"),
      currency: read.currency(),
    });
    const { schedule: _schedule, ...figures } = loan;
    return { ...figures, ...amounts };
  },
  formats: {
    "example.vehiclePrice": money,
    "example.downPayment": money,
    "example.tradeIn": money,
    "example.salesTaxRate": percent,
    "example.annualRate": percent,
    "result.payment": money,
    "result.finalPayment": money,
    "result.totalInterest": money,
    "result.totalPaid": money,
    "result.salesTax": money,
    "result.amountFinanced": money,
    "result.totalCost": money,
  },
};
