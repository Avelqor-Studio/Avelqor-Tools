// Personal loan calculator state: the fragment schema, the fields, and the
// mapping from the fields to the personal loan model and its results. The island is the shared
// LoanTool shell (src/tools/loan-calculator/LoanTool.svelte). No DOM, so it is tested in node.
import { t, type UiKey } from "../../i18n";
import { CURRENCY_CODES, LOAN_NUMBER_RULES, type NumberRule } from "../../lib/finance";
import {
  calculatePersonalLoan,
  FEE_MODES,
  FEE_TREATMENTS,
  feeRule,
  PERSONAL_LOAN_RULES,
  type PersonalLoanInput,
  type PersonalLoanIssue,
  validatePersonalLoan,
} from "../../lib/finance/personal-loan";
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

/** Fragment fields. Defaults are a generic starting loan, not tied to a country: no fee. */
export const FIELDS = {
  amount: numberField({ min: 0.01, max: MAX, default: 10_000, step: 0.001 }),
  annualRate: numberField({ min: 0, max: 100, default: 10, step: 0.001 }),
  termMonths: numberField({ min: 1, max: 240, default: 36, step: 1 }),
  // An amount or a percentage, per feeMode: the model checks it against the mode.
  fee: numberField({ min: 0, max: MAX, default: 0, step: 0.001 }),
  feeMode: enumField(FEE_MODES, "percent"),
  feeTreatment: enumField(FEE_TREATMENTS, "deducted"),
  // Empty: one month after today, so a link never carries a date that has gone stale.
  firstPaymentDate: stringField({ default: "", maxLength: 10 }),
  // `auto`: the visitor's locale picks the currency.
  currency: enumField(["auto", ...CURRENCY_CODES], "auto"),
};

/** State field → fragment key. */
export const STATE_KEYS = {
  amount: "a",
  annualRate: "r",
  termMonths: "n",
  fee: "f",
  feeMode: "m",
  feeTreatment: "t",
  firstPaymentDate: "d",
  currency: "c",
} as const satisfies Record<keyof typeof FIELDS, string>;

export const codec = defineUrlState(FIELDS, { stateKeys: STATE_KEYS, sensitiveKeys: [] });

/** The model's input from the fields: an empty fee counts as 0. */
function toInput(
  draft: LoanToolDraft,
  currency: string,
  firstPaymentDate: string,
): PersonalLoanInput {
  return {
    amount: required(draft["amount"]),
    annualRate: required(draft["annualRate"]),
    termMonths: required(draft["termMonths"]),
    fee: optional(draft["fee"]),
    feeMode: draft["feeMode"] as PersonalLoanInput["feeMode"],
    feeTreatment: draft["feeTreatment"] as PersonalLoanInput["feeTreatment"],
    firstPaymentDate,
    currency,
  };
}

export const FIELD_SPECS: readonly FieldSpec[] = [
  {
    kind: "number",
    key: "amount",
    label: "ln.amount",
    required: true,
    inputmode: "decimal",
    step: "any",
  },
  {
    kind: "number",
    key: "annualRate",
    label: "ln.annualRate",
    hint: "pl.annualRate.hint",
    required: true,
    inputmode: "decimal",
    max: 100,
    step: "any",
  },
  {
    kind: "number",
    key: "termMonths",
    label: "ln.termMonths",
    required: true,
    inputmode: "numeric",
    max: 240,
    step: 1,
  },
  {
    kind: "number",
    key: "fee",
    label: "pl.fee",
    hint: "pl.fee.hint",
    inputmode: "decimal",
    step: "any",
  },
  {
    kind: "select",
    key: "feeMode",
    label: "pl.feeMode",
    options: [
      { value: "percent", label: "pl.feeMode.percent" },
      { value: "amount", label: "pl.feeMode.amount" },
    ],
  },
  {
    kind: "select",
    key: "feeTreatment",
    label: "pl.feeTreatment",
    options: [
      { value: "deducted", label: "pl.feeTreatment.deducted" },
      { value: "added", label: "pl.feeTreatment.added" },
    ],
  },
  { kind: "date", key: "firstPaymentDate", label: "ln.firstDate", hint: "mg.firstDate.hint" },
];

function rule(issue: PersonalLoanIssue, input: PersonalLoanInput): NumberRule | undefined {
  switch (issue.key) {
    case "annualRate":
      return LOAN_NUMBER_RULES.annualRate;
    case "fee":
      return feeRule(input.feeMode);
    case "amount":
    case "termMonths":
      return PERSONAL_LOAN_RULES[issue.key];
    default:
      return undefined;
  }
}

const WORDING: Partial<Record<keyof PersonalLoanInput, IssueWording>> = {
  termMonths: { range: "ln.error.termMonths", decimals: "ln.error.termMonths" },
  fee: { exceeds: "pl.error.fee" },
  amount: { total: "pl.error.total" },
};

export const config: LoanToolConfig = {
  codec,
  fields: FIELD_SPECS,
  schedule: {
    file: "personal-loan-schedule.csv",
    columns: CSV_COLUMNS_NO_EXTRA,
    caption: "ln.schedule.captionNoExtra",
  },
  evaluate(draft, { currency, firstPaymentDate, locale, format }) {
    const input = toInput(draft, currency, firstPaymentDate);
    const issues = validatePersonalLoan(input);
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
    const result = calculatePersonalLoan(input);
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
        key: "fee",
        label: label("pl.feeResult"),
        value: format.money(result.fee),
        note: label(`pl.feeResult.${input.feeTreatment}`),
      },
      {
        key: "amountReceived",
        label: label("pl.amountReceived"),
        value: format.money(result.amountReceived),
      },
      {
        key: "amountBorrowed",
        label: label("pl.amountBorrowed"),
        value: format.money(result.amountBorrowed),
        note: label("pl.amountBorrowed.hint"),
      },
      {
        key: "totalInterest",
        label: label("ln.totalInterest"),
        value: format.money(loan.totalInterest),
      },
      {
        key: "totalCost",
        label: label("pl.totalCost"),
        value: format.money(result.totalCost),
        note: label("pl.totalCost.hint"),
      },
      {
        key: "totalPaid",
        label: label("ln.totalPaid"),
        value: format.money(loan.totalPaid),
        note: label("pl.totalPaid.hint"),
      },
    ];
    // Without a fee the rate with the fee is the entered rate, up to rounding: not shown.
    if (result.fee > 0) {
      items.push(
        {
          key: "annualRateWithFee",
          label: label("pl.rateWithFee"),
          value: format.percent(result.annualRateWithFee),
          note: label("pl.rateWithFee.hint"),
        },
        {
          key: "effectiveAnnualRate",
          label: label("pl.effectiveRate"),
          value: format.percent(result.effectiveAnnualRate),
          note: label("pl.effectiveRate.hint"),
        },
      );
    }
    items.push(
      { key: "payoffDate", label: label("ln.payoffDate"), value: format.date(loan.payoffDate) },
      { key: "periods", label: label("ln.payments"), value: format.number(loan.periods) },
    );
    return { ok: true, loan, items };
  },
};
