// Car loan calculator state: the fragment schema, the fields, and the mapping
// from the fields to the car loan model and its results. The island is the shared LoanTool shell
// (src/tools/loan-calculator/LoanTool.svelte). No DOM, so it is tested in node.
import { t, type UiKey } from "../../i18n";
import { CURRENCY_CODES, LOAN_NUMBER_RULES, type NumberRule } from "../../lib/finance";
import {
  CAR_LOAN_RULES,
  type CarLoanInput,
  type CarLoanIssue,
  calculateCarLoan,
  TAX_BASES,
  validateCarLoan,
} from "../../lib/finance/car-loan";
import { defineUrlState, enumField, numberField, stringField } from "../../lib/url-state";
import { CSV_COLUMNS_NO_EXTRA } from "../loan-calculator/csv";
import {
  type FieldSpec,
  type IssueWording,
  issueText,
  type LoanToolConfig,
  type LoanToolDraft,
  optional,
  required,
  type SummaryItem,
} from "../loan-calculator/loan-tool";

const MAX = LOAN_NUMBER_RULES.principal.max;

/** Amounts take up to 3 decimals, the most any ISO 4217 minor unit has, so KWD links round-trip. */
const money = (min: number, value: number) =>
  numberField({ min, max: MAX, default: value, step: 0.001 });

/** Fragment fields. Defaults are a generic starting car loan, not tied to a country: no tax. */
export const FIELDS = {
  vehiclePrice: money(0.01, 30_000),
  downPayment: money(0, 3_000),
  tradeIn: money(0, 0),
  salesTaxRate: numberField({ min: 0, max: 100, default: 0, step: 0.001 }),
  taxBase: enumField(TAX_BASES, "price"),
  annualRate: numberField({ min: 0, max: 100, default: 7, step: 0.001 }),
  termMonths: numberField({ min: 1, max: 120, default: 60, step: 1 }),
  // Empty: one month after today, so a link never carries a date that has gone stale.
  firstPaymentDate: stringField({ default: "", maxLength: 10 }),
  // `auto`: the visitor's locale picks the currency.
  currency: enumField(["auto", ...CURRENCY_CODES], "auto"),
};

/** State field → fragment key. */
export const STATE_KEYS = {
  vehiclePrice: "p",
  downPayment: "q",
  tradeIn: "t",
  salesTaxRate: "s",
  taxBase: "b",
  annualRate: "r",
  termMonths: "n",
  firstPaymentDate: "d",
  currency: "c",
} as const satisfies Record<keyof typeof FIELDS, string>;

export const codec = defineUrlState(FIELDS, { stateKeys: STATE_KEYS, sensitiveKeys: [] });

/** The model's input from the fields: empty optional amounts and tax count as 0. */
function toInput(draft: LoanToolDraft, currency: string, firstPaymentDate: string): CarLoanInput {
  return {
    vehiclePrice: required(draft["vehiclePrice"]),
    downPayment: optional(draft["downPayment"]),
    tradeIn: optional(draft["tradeIn"]),
    salesTaxRate: optional(draft["salesTaxRate"]),
    taxBase: draft["taxBase"] as CarLoanInput["taxBase"],
    annualRate: required(draft["annualRate"]),
    termMonths: required(draft["termMonths"]),
    firstPaymentDate,
    currency,
  };
}

export const FIELD_SPECS: readonly FieldSpec[] = [
  {
    kind: "number",
    key: "vehiclePrice",
    label: "cl.price",
    required: true,
    inputmode: "decimal",
    step: "any",
  },
  {
    kind: "number",
    key: "annualRate",
    label: "ln.annualRate",
    required: true,
    inputmode: "decimal",
    max: 100,
    step: "any",
  },
  {
    kind: "number",
    key: "downPayment",
    label: "cl.downPayment",
    inputmode: "decimal",
    step: "any",
  },
  {
    kind: "number",
    key: "tradeIn",
    label: "cl.tradeIn",
    hint: "cl.tradeIn.hint",
    inputmode: "decimal",
    step: "any",
  },
  {
    kind: "number",
    key: "salesTaxRate",
    label: "cl.salesTax",
    hint: "cl.salesTax.hint",
    inputmode: "decimal",
    max: 100,
    step: "any",
  },
  {
    kind: "select",
    key: "taxBase",
    label: "cl.taxBase",
    options: [
      { value: "price", label: "cl.taxBase.price" },
      { value: "afterTradeIn", label: "cl.taxBase.afterTradeIn" },
    ],
  },
  {
    kind: "number",
    key: "termMonths",
    label: "ln.termMonths",
    required: true,
    inputmode: "numeric",
    max: 120,
    step: 1,
  },
  { kind: "date", key: "firstPaymentDate", label: "ln.firstDate", hint: "mg.firstDate.hint" },
];

function rule(issue: CarLoanIssue): NumberRule | undefined {
  switch (issue.key) {
    case "annualRate":
      return LOAN_NUMBER_RULES.annualRate;
    case "vehiclePrice":
    case "downPayment":
    case "tradeIn":
    case "salesTaxRate":
    case "termMonths":
      return CAR_LOAN_RULES[issue.key];
    default:
      return undefined;
  }
}

const WORDING: Partial<Record<keyof CarLoanInput, IssueWording>> = {
  termMonths: { range: "ln.error.termMonths", decimals: "ln.error.termMonths" },
  downPayment: { exceeds: "cl.error.downPayment" },
  vehiclePrice: { total: "cl.error.total" },
};

export const config: LoanToolConfig = {
  codec,
  fields: FIELD_SPECS,
  schedule: {
    file: "car-loan-schedule.csv",
    columns: CSV_COLUMNS_NO_EXTRA,
    caption: "ln.schedule.captionNoExtra",
  },
  evaluate(draft, { currency, firstPaymentDate, locale, format }) {
    const input = toInput(draft, currency, firstPaymentDate);
    const issues = validateCarLoan(input);
    if (issues.length > 0) {
      return {
        ok: false,
        errors: new Map(
          issues.map((issue) => [
            issue.key,
            issueText(issue, rule(issue), locale, format.number, WORDING[issue.key]),
          ]),
        ),
      };
    }
    const result = calculateCarLoan(input);
    const { loan } = result;
    const label = (key: UiKey) => t(key, {}, locale);
    const items: SummaryItem[] = [
      {
        key: "payment",
        label: label("ln.payment.monthly"),
        value: format.money(loan.payment),
        primary: true,
      },
      {
        key: "amountFinanced",
        label: label("cl.amountFinanced"),
        value: format.money(result.amountFinanced),
        note: label("cl.amountFinanced.hint"),
      },
      { key: "salesTax", label: label("cl.salesTaxResult"), value: format.money(result.salesTax) },
      {
        key: "totalInterest",
        label: label("ln.totalInterest"),
        value: format.money(loan.totalInterest),
      },
      {
        key: "totalPaid",
        label: label("ln.totalPaid"),
        value: format.money(loan.totalPaid),
        note: label("cl.totalPaid.hint"),
      },
      {
        key: "totalCost",
        label: label("cl.totalCost"),
        value: format.money(result.totalCost),
        note: label("cl.totalCost.hint"),
      },
      { key: "payoffDate", label: label("ln.payoffDate"), value: format.date(loan.payoffDate) },
      { key: "periods", label: label("ln.payments"), value: format.number(loan.periods) },
    ];
    return { ok: true, loan, items };
  },
};
