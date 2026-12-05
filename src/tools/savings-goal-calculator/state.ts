// Savings goal calculator state: the fragment schema, the fields, and the mapping
// from the fields to the savings goal model and its results, in its two modes (how much each
// month, how long). The island is the shared growth shell (GrowthTool.svelte). No DOM, so it is
// tested in node.
import { type Locale, t, type UiKey } from "../../i18n";
import { CURRENCY_CODES, type NumberRule } from "../../lib/finance";
import { COMPOUNDING, type Compounding, TIMINGS } from "../../lib/finance/compound";
import {
  calculateSavingsGoal,
  GOAL_MODES,
  goalRule,
  SAVINGS_GOAL_RULES,
  type SavingsGoalInput,
  type SavingsGoalIssue,
  type SavingsGoalResult,
  validateSavingsGoal,
} from "../../lib/finance/savings-goal";
import { defineUrlState, enumField, numberField } from "../../lib/url-state";
import {
  choice,
  duration,
  type GrowthFieldSpec,
  type GrowthFormats,
  type GrowthToolConfig,
  lastResult,
} from "../compound-interest/growth-tool";
import {
  type IssueWording,
  issueText,
  type LoanToolDraft,
  optional,
  required,
  type SummaryItem,
} from "../loan-calculator/loan-tool";

const R = SAVINGS_GOAL_RULES;

/** Amounts take up to 3 decimals, the most any ISO 4217 minor unit has, so KWD links round-trip. */
const money = (max: number, value: number) =>
  numberField({ min: 0, max, default: value, step: 0.001 });

/** Weeks in a year, for the "about … a week" note: 12 months ÷ 52 weeks. */
const WEEKS_PER_YEAR = 52;

/** Fragment fields. Defaults are a generic goal, not tied to a country or product. */
export const FIELDS = {
  mode: enumField(GOAL_MODES, "monthly"),
  goal: money(R.goal.max, 10_000),
  currentSavings: money(R.currentSavings.max, 1_000),
  years: numberField({ min: 0, max: 100, default: 3, step: 1 }),
  months: numberField({ min: 0, max: 11, default: 0, step: 1 }),
  monthlyAmount: money(R.monthlyAmount.max, 250),
  annualRate: numberField({ min: 0, max: 100, default: 4, step: 0.001 }),
  compounding: enumField(Object.keys(COMPOUNDING) as Compounding[], "monthly"),
  timing: enumField(TIMINGS, "end"),
  // `auto`: the visitor's locale picks the currency.
  currency: enumField(["auto", ...CURRENCY_CODES], "auto"),
};

/** State field → fragment key. */
export const STATE_KEYS = {
  mode: "w",
  goal: "g",
  currentSavings: "s",
  years: "y",
  months: "n",
  monthlyAmount: "m",
  annualRate: "r",
  compounding: "f",
  timing: "t",
  currency: "c",
} as const satisfies Record<keyof typeof FIELDS, string>;

const codec = defineUrlState(FIELDS, { stateKeys: STATE_KEYS, sensitiveKeys: [] });

/** The model's input from the fields: empty optional numbers count as 0. */
function toInput(draft: LoanToolDraft, currency: string): SavingsGoalInput {
  return {
    mode: draft["mode"] as SavingsGoalInput["mode"],
    goal: required(draft["goal"]),
    currentSavings: optional(draft["currentSavings"]),
    annualRate: optional(draft["annualRate"]),
    compounding: draft["compounding"] as Compounding,
    years: optional(draft["years"]),
    months: optional(draft["months"]),
    monthlyAmount: required(draft["monthlyAmount"]),
    timing: draft["timing"] as SavingsGoalInput["timing"],
    currency,
  };
}

const monthlyMode = (draft: LoanToolDraft) => choice(draft["mode"]) !== "time";
const timeMode = (draft: LoanToolDraft) => choice(draft["mode"]) === "time";

const FIELD_SPECS: readonly GrowthFieldSpec[] = [
  {
    kind: "radio",
    key: "mode",
    label: "sg.mode",
    options: [
      { value: "monthly", label: "sg.mode.monthly" },
      { value: "time", label: "sg.mode.time" },
    ],
  },
  {
    kind: "number",
    key: "goal",
    label: "sg.goal",
    required: true,
    inputmode: "decimal",
    step: "any",
  },
  {
    kind: "number",
    key: "currentSavings",
    label: "sg.currentSavings",
    inputmode: "decimal",
    step: "any",
  },
  {
    kind: "number",
    key: "years",
    label: "sg.years",
    inputmode: "numeric",
    max: 100,
    step: 1,
    shown: monthlyMode,
  },
  {
    kind: "number",
    key: "months",
    label: "ci.months",
    inputmode: "numeric",
    max: 11,
    step: 1,
    shown: monthlyMode,
  },
  {
    kind: "number",
    key: "monthlyAmount",
    label: "sg.monthlyAmount",
    required: true,
    inputmode: "decimal",
    step: "any",
    shown: timeMode,
  },
  {
    kind: "number",
    key: "annualRate",
    label: "sg.annualRate",
    hint: "sg.annualRate.hint",
    inputmode: "decimal",
    max: 100,
    step: "any",
  },
  {
    kind: "select",
    key: "compounding",
    label: "ci.compounding",
    options: (Object.keys(COMPOUNDING) as Compounding[]).map((value) => ({
      value,
      label: `ci.compounding.${value}` as const,
    })),
  },
  {
    kind: "select",
    key: "timing",
    label: "sg.timing",
    options: [
      { value: "end", label: "ci.timing.end" },
      { value: "start", label: "ci.timing.start" },
    ],
  },
];

const WHOLE: IssueWording = { range: "gr.error.whole", decimals: "gr.error.whole" };
const WORDING: Partial<Record<keyof SavingsGoalInput, IssueWording>> = {
  years: { ...WHOLE, total: "sg.error.length" },
  months: WHOLE,
};

function rule(issue: SavingsGoalIssue, input: SavingsGoalInput): NumberRule | undefined {
  switch (issue.key) {
    case "goal":
      return goalRule(input.currency);
    case "currentSavings":
    case "annualRate":
    case "years":
    case "months":
    case "monthlyAmount":
      return R[issue.key];
    default:
      return undefined;
  }
}

/** The sentence above the figures, when the goal needs no saving or is out of reach. */
function message(result: SavingsGoalResult, locale: Locale) {
  switch (result.status) {
    case "reached":
      return t("sg.message.reached", {}, locale);
    case "interestOnly":
      return t("sg.message.interestOnly", {}, locale);
    case "never":
      return t("sg.message.never", {}, locale);
    default:
      return undefined;
  }
}

function headline(
  input: SavingsGoalInput,
  result: SavingsGoalResult,
  locale: Locale,
  format: GrowthFormats,
): SummaryItem {
  if (input.mode === "monthly") {
    return {
      key: "monthlyAmount",
      label: t("sg.monthlyNeeded", {}, locale),
      value: format.money(result.monthlyAmount),
      note: t(
        "sg.monthlyNeeded.hint",
        { weekly: format.money((result.monthlyAmount * 12) / WEEKS_PER_YEAR) },
        locale,
      ),
      primary: true,
    };
  }
  return {
    key: "timeToGoal",
    label: t("sg.timeToGoal", {}, locale),
    value:
      result.months === null
        ? t("sg.timeToGoal.never", {}, locale)
        : duration(result.months, locale, format.number),
    primary: true,
  };
}

/** The model, run again only when its input changes (not on a locale switch). */
const calculateOnce = lastResult(calculateSavingsGoal);

export const config: GrowthToolConfig = {
  codec,
  fields: FIELD_SPECS,
  evaluate(draft, { currency, locale, format }) {
    const input = toInput(draft, currency);
    const issues = validateSavingsGoal(input);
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
    const result = calculateOnce(input);
    const label = (key: UiKey) => t(key, {}, locale);
    // A goal met already needs no time: the message says so, without a "0 months" figure.
    const reachedInTime = input.mode === "time" && result.status === "reached";
    const items: SummaryItem[] = reachedInTime ? [] : [headline(input, result, locale, format)];
    if (result.yearly.length > 0) {
      items.push(
        {
          key: "totalContributions",
          label: label("sg.totalContributions"),
          value: format.money(result.totalContributions),
          note: label("sg.totalContributions.hint"),
        },
        {
          key: "totalInterest",
          label: label("sg.totalInterest"),
          value: format.money(result.totalInterest),
        },
        {
          key: "finalBalance",
          label: label("sg.finalBalance"),
          value: format.money(result.finalBalance),
          note:
            input.mode === "monthly" && result.status === "saving"
              ? label("sg.finalBalance.rounded")
              : t("sg.finalBalance.hint", { goal: format.money(input.goal) }, locale),
        },
      );
    }
    const text = message(result, locale);
    return {
      ok: true,
      items,
      ...(text ? { message: text } : {}),
      table:
        result.yearly.length === 0
          ? null
          : {
              file: "savings-goal-plan.csv",
              caption: "sg.table.caption",
              columns: [
                { key: "year", label: "gr.col.year", kind: "number" },
                { key: "contributions", label: "gr.col.paidIn", kind: "money" },
                { key: "interest", label: "gr.col.interest", kind: "money" },
                { key: "balance", label: "gr.col.balance", kind: "money" },
              ],
              rows: result.yearly.map((row) => ({ ...row })),
            },
    };
  },
};
