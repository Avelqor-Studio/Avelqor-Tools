// Mortgage calculator state: the fragment schema, the fields, and the mapping
// from the fields to the mortgage model and its results. The island is the shared LoanTool shell
// (src/tools/loan-calculator/LoanTool.svelte). No DOM, so it is tested in node.
import { t, type UiKey } from "../../i18n";
import { CURRENCY_CODES, LOAN_NUMBER_RULES, type NumberRule } from "../../lib/finance";
import {
  calculateMortgage,
  DOWN_PAYMENT_MODES,
  downPaymentRule,
  MORTGAGE_RULES,
  type MortgageInput,
  type MortgageIssue,
  validateMortgage,
} from "../../lib/finance/mortgage";
import { defineUrlState, enumField, numberField, stringField } from "../../lib/url-state";
import { CSV_COLUMNS } from "../loan-calculator/csv";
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

/** Fragment fields. Defaults are a generic starting mortgage, not tied to a country. */
export const FIELDS = {
  homePrice: money(0.01, 300_000),
  // An amount or a percentage, per downPaymentMode: the model checks it against the mode.
  downPayment: money(0, 20),
  downPaymentMode: enumField(DOWN_PAYMENT_MODES, "percent"),
  annualRate: numberField({ min: 0, max: 100, default: 6, step: 0.001 }),
  termYears: numberField({ min: 1, max: 40, default: 25, step: 1 }),
  propertyTax: money(0, 0),
  homeInsurance: money(0, 0),
  otherCosts: money(0, 0),
  extraPayment: money(0, 0),
  // Empty: one month after today, so a link never carries a date that has gone stale.
  firstPaymentDate: stringField({ default: "", maxLength: 10 }),
  // `auto`: the visitor's locale picks the currency.
  currency: enumField(["auto", ...CURRENCY_CODES], "auto"),
};

/** State field → fragment key. */
export const STATE_KEYS = {
  homePrice: "h",
  downPayment: "q",
  downPaymentMode: "m",
  annualRate: "r",
  termYears: "y",
  propertyTax: "t",
  homeInsurance: "i",
  otherCosts: "o",
  extraPayment: "x",
  firstPaymentDate: "d",
  currency: "c",
} as const satisfies Record<keyof typeof FIELDS, string>;

export const codec = defineUrlState(FIELDS, { stateKeys: STATE_KEYS, sensitiveKeys: [] });

/** The model's input from the fields: empty optional amounts count as 0. */
function toInput(draft: LoanToolDraft, currency: string, firstPaymentDate: string): MortgageInput {
  return {
    homePrice: required(draft["homePrice"]),
    downPayment: optional(draft["downPayment"]),
    downPaymentMode: draft["downPaymentMode"] as MortgageInput["downPaymentMode"],
    annualRate: required(draft["annualRate"]),
    termYears: required(draft["termYears"]),
    propertyTax: optional(draft["propertyTax"]),
    homeInsurance: optional(draft["homeInsurance"]),
    otherCosts: optional(draft["otherCosts"]),
    extraPayment: optional(draft["extraPayment"]),
    firstPaymentDate,
    currency,
  };
}

export const FIELD_SPECS: readonly FieldSpec[] = [
  {
    kind: "number",
    key: "homePrice",
    label: "mg.homePrice",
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
    label: "mg.downPayment",
    hint: "mg.downPayment.hint",
    inputmode: "decimal",
    step: "any",
  },
  {
    kind: "select",
    key: "downPaymentMode",
    label: "mg.downPaymentMode",
    options: [
      { value: "percent", label: "mg.downPaymentMode.percent" },
      { value: "amount", label: "mg.downPaymentMode.amount" },
    ],
  },
  {
    kind: "number",
    key: "termYears",
    label: "mg.termYears",
    required: true,
    inputmode: "numeric",
    max: 40,
    step: 1,
  },
  {
    kind: "number",
    key: "extraPayment",
    label: "mg.extra",
    hint: "ln.extra.hint",
    inputmode: "decimal",
    step: "any",
  },
  {
    kind: "number",
    key: "propertyTax",
    label: "mg.propertyTax",
    hint: "mg.propertyTax.hint",
    inputmode: "decimal",
    step: "any",
  },
  {
    kind: "number",
    key: "homeInsurance",
    label: "mg.homeInsurance",
    hint: "mg.homeInsurance.hint",
    inputmode: "decimal",
    step: "any",
  },
  {
    kind: "number",
    key: "otherCosts",
    label: "mg.otherCosts",
    hint: "mg.otherCosts.hint",
    inputmode: "decimal",
    step: "any",
  },
  { kind: "date", key: "firstPaymentDate", label: "ln.firstDate", hint: "mg.firstDate.hint" },
];

function rule(issue: MortgageIssue, input: MortgageInput): NumberRule | undefined {
  switch (issue.key) {
    case "downPayment":
      return downPaymentRule(input.downPaymentMode);
    case "annualRate":
    case "extraPayment":
      return LOAN_NUMBER_RULES[issue.key];
    case "homePrice":
    case "termYears":
    case "propertyTax":
    case "homeInsurance":
    case "otherCosts":
      return MORTGAGE_RULES[issue.key];
    default:
      return undefined;
  }
}

const WORDING: Partial<Record<keyof MortgageInput, IssueWording>> = {
  termYears: { range: "mg.error.term", decimals: "mg.error.term" },
  downPayment: { exceeds: "mg.error.downPayment" },
};

export const config: LoanToolConfig = {
  codec,
  fields: FIELD_SPECS,
  schedule: { file: "mortgage-schedule.csv", columns: CSV_COLUMNS, caption: "mg.schedule.caption" },
  evaluate(draft, { currency, firstPaymentDate, locale, format }) {
    const input = toInput(draft, currency, firstPaymentDate);
    const issues = validateMortgage(input);
    if (issues.length > 0) {
      return {
        ok: false,
        errors: new Map(
          issues.map((issue) => [
            issue.key,
            issueText(issue, rule(issue, input), locale, format.number, WORDING[issue.key]),
          ]),
        ),
      };
    }
    const result = calculateMortgage(input);
    const { loan } = result;
    const label = (key: UiKey) => t(key, {}, locale);
    const items: SummaryItem[] = [
      {
        key: "totalMonthlyPayment",
        label: label("mg.totalMonthly"),
        value: format.money(result.totalMonthlyPayment),
        note:
          input.extraPayment > 0
            ? t("mg.totalMonthly.extra", { extra: format.money(input.extraPayment) }, locale)
            : label("mg.totalMonthly.hint"),
        primary: true,
      },
      { key: "payment", label: label("mg.principalInterest"), value: format.money(loan.payment) },
      {
        key: "monthlyCosts",
        label: label("mg.monthlyCosts"),
        value: format.money(result.monthlyCosts),
        note: label("mg.monthlyCosts.hint"),
      },
      {
        key: "loanAmount",
        label: label("mg.loanAmount"),
        value: format.money(result.loanAmount),
        note: t("mg.loanAmount.hint", { percent: format.percent(result.loanToValue) }, locale),
      },
      {
        key: "downPayment",
        label: label("mg.downPaymentResult"),
        value: format.money(result.downPayment),
        note: t(
          "mg.downPaymentResult.hint",
          { percent: format.percent(result.downPaymentPercent) },
          locale,
        ),
      },
      {
        key: "totalInterest",
        label: label("ln.totalInterest"),
        value: format.money(loan.totalInterest),
      },
      {
        key: "totalPaid",
        label: label("ln.totalPaid"),
        value: format.money(loan.totalPaid),
        note: label("mg.totalPaid.hint"),
      },
      { key: "payoffDate", label: label("ln.payoffDate"), value: format.date(loan.payoffDate) },
      { key: "periods", label: label("ln.payments"), value: format.number(loan.periods) },
    ];
    if (input.extraPayment > 0) {
      items.push(
        {
          key: "interestSaved",
          label: label("ln.interestSaved"),
          value: format.money(loan.interestSaved),
          note: label("ln.savedNote"),
        },
        {
          key: "periodsSaved",
          label: label("ln.paymentsSaved"),
          value: format.number(loan.periodsSaved),
        },
      );
    }
    return { ok: true, loan, items };
  },
};
