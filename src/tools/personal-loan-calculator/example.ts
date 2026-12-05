import { calculatePersonalLoan, FEE_TREATMENTS } from "../../lib/finance/personal-loan";
import { exampleReader } from "../loan-calculator/example-inputs";
import type { ToolExample } from "../types";

// The worked example: the page shows the figures of the frontmatter `example`,
// so no number in the copy is typed by hand. The example is in pounds sterling: amounts
// are formatted in EXAMPLE_CURRENCY, and an example in another currency is refused. Its symbol is in
// the site's font subset (src/styles/fonts.css); ₹, for example, is not, and a page full of them
// pays for a system font fallback during its first layout.

const EXAMPLE_CURRENCY = "GBP";

const KEYS = [
  "amount",
  "annualRate",
  "termMonths",
  "fee",
  "feeMode",
  "feeTreatment",
  "firstPaymentDate",
  "currency",
] as const;

const money: Intl.NumberFormatOptions = { style: "currency", currency: EXAMPLE_CURRENCY };
// Percent units (6 means 6 %), so "unit" and not "percent", which would print 600 %.
const percent = (digits: number): Intl.NumberFormatOptions => ({
  style: "unit",
  unit: "percent",
  maximumFractionDigits: digits,
});

export const example: ToolExample = {
  compute: (inputs) => {
    const read = exampleReader(inputs, KEYS, "personal loan calculator", EXAMPLE_CURRENCY);
    const { loan, ...amounts } = calculatePersonalLoan({
      amount: read.number("amount"),
      annualRate: read.number("annualRate"),
      termMonths: read.number("termMonths"),
      fee: read.number("fee"),
      // Formatted as a percentage below, so the example enters the fee as one.
      feeMode: read.choice("feeMode", ["percent"] as const),
      feeTreatment: read.choice("feeTreatment", FEE_TREATMENTS),
      firstPaymentDate: read.text("firstPaymentDate"),
      currency: read.currency(),
    });
    const { schedule: _schedule, ...figures } = loan;
    return { ...figures, ...amounts };
  },
  formats: {
    "example.amount": money,
    "example.annualRate": percent(3),
    "example.fee": percent(3),
    "result.payment": money,
    "result.finalPayment": money,
    "result.totalInterest": money,
    "result.totalPaid": money,
    "result.fee": money,
    "result.amountReceived": money,
    "result.amountBorrowed": money,
    "result.totalCost": money,
    // As the island shows them: two decimals.
    "result.annualRateWithFee": percent(2),
    "result.effectiveAnnualRate": percent(2),
  },
};
