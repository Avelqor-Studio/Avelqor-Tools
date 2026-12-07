// The UK take-home pay calculator's state and results: the fragment schema, the field choices, and
// the mapping from the fields to the model's input and from its result to what the page shows. No
// DOM, so it is tested in node. It never imports the model: the island gets the result for the
// defaults from the page (island-data.ts) and loads the model with its rules after hydration
// (src/lib/payroll/load.ts), so neither is in the page's initial JS.
import "../../i18n/take-home";
import { contentFormatters, type Locale, t, type UiKey } from "../../i18n";
import type { UkCalculate } from "../../lib/payroll/load";
import {
  DEDUCTIONS,
  type DeductionId,
  MAX_PAY,
  PAY_PERIODS,
  PAY_RULE,
  type PayPeriod,
  PENSION_METHODS,
  PENSION_RULE,
  STUDENT_LOANS,
  UK_REGIONS,
  type UkTakeHomeInput,
  type UkTakeHomeResult,
  validateUkTakeHome,
} from "../../lib/payroll/uk-input";
import { booleanField, defineUrlState, enumField, numberField } from "../../lib/url-state";
import { issueText, type LoanToolDraft, required } from "../loan-calculator/loan-tool";

export type TakeHomeDraft = LoanToolDraft;

/** Debounce between typing and new results, as on the other finance pages. */
export const DEBOUNCE_MS = 120;
/** Quiet time before the screen-reader status announces the headline figure. */
export const ANNOUNCE_MS = 1000;

/**
 * The defaults, which are the page's worked example (`example` in its en.md; a test checks):
 * £40,000 a year in England or Northern Ireland, with no student loan and no pension.
 */
export const DEFAULTS = {
  pay: 40_000,
  per: "year",
  region: "england-ni",
  studentLoan: "none",
  postgraduateLoan: false,
  pensionPercent: 0,
  pensionMethod: "net-pay",
} as const satisfies UkTakeHomeInput;

// --- Fragment ------------------------------------------------------------------------------------

export const FIELDS = {
  pay: numberField({ min: 0, max: MAX_PAY, default: DEFAULTS.pay, step: 0.01 }),
  per: enumField(PAY_PERIODS, DEFAULTS.per),
  region: enumField(UK_REGIONS, DEFAULTS.region),
  studentLoan: enumField(STUDENT_LOANS, DEFAULTS.studentLoan),
  postgraduateLoan: booleanField(DEFAULTS.postgraduateLoan),
  pensionPercent: numberField({ min: 0, max: 100, default: DEFAULTS.pensionPercent, step: 0.01 }),
  pensionMethod: enumField(PENSION_METHODS, DEFAULTS.pensionMethod),
};

/** State field → fragment key. */
export const STATE_KEYS = {
  pay: "p",
  per: "f",
  region: "r",
  studentLoan: "s",
  postgraduateLoan: "g",
  pensionPercent: "c",
  pensionMethod: "m",
} as const satisfies Record<keyof typeof FIELDS, string>;

export const codec = defineUrlState(FIELDS, { stateKeys: STATE_KEYS, sensitiveKeys: [] });

/** A decoded fragment; `replaced` when a value could not be read and kept its default. */
export function decodeState(hash: string): { state: TakeHomeDraft; replaced: boolean } {
  const { state, issues } = codec.decode(hash);
  return { state: { ...state }, replaced: issues.length > 0 };
}

const choice = <T extends string>(list: readonly T[], value: unknown, fallback: T): T =>
  typeof value === "string" && (list as readonly string[]).includes(value)
    ? (value as T)
    : fallback;

/** The model's input from the draft; numbers left empty stay NaN and fail validation. */
function inputOf(draft: TakeHomeDraft): UkTakeHomeInput {
  const pension = draft["pensionPercent"];
  return {
    pay: required(draft["pay"]),
    per: choice(PAY_PERIODS, draft["per"], DEFAULTS.per),
    region: choice(UK_REGIONS, draft["region"], DEFAULTS.region),
    studentLoan: choice(STUDENT_LOANS, draft["studentLoan"], DEFAULTS.studentLoan),
    postgraduateLoan: draft["postgraduateLoan"] === true,
    // Optional: an empty field is no pension.
    pensionPercent: pension === null || pension === undefined ? 0 : required(pension),
    pensionMethod: choice(PENSION_METHODS, draft["pensionMethod"], DEFAULTS.pensionMethod),
  };
}

/** The state written to the fragment, from a valid draft. */
export const shareState = (draft: TakeHomeDraft): UkTakeHomeInput => inputOf(draft);

const sameInput = (a: UkTakeHomeInput, b: UkTakeHomeInput): boolean =>
  (Object.keys(a) as (keyof UkTakeHomeInput)[]).every((key) => Object.is(a[key], b[key]));

// --- What the page passes the island ---------------------------------------------------------

export interface TakeHomeSource {
  readonly id: string;
  readonly authority: string;
  readonly title: string;
  readonly url: string;
  /** The day the source was read, "YYYY-MM-DD". */
  readonly checked: string;
}

/** Read on the server from the rules, so the island never needs them to show the sources. */
export interface TakeHomeData {
  readonly taxYear: { readonly label: string; readonly from: string; readonly to: string };
  readonly sources: readonly TakeHomeSource[];
  /** The basic rate a relief-at-source scheme adds, as a percent string ("20"). */
  readonly reliefRate: string;
  /** The defaults' result, so the server render shows it before the model loads. */
  readonly seed: { readonly input: UkTakeHomeInput; readonly result: UkTakeHomeResult };
}

// --- Results -------------------------------------------------------------------------------------

export interface TakeHomeFormats {
  /** Pounds: the calculator works in GBP only. */
  readonly money: (value: number) => string;
  readonly number: (value: number) => string;
  readonly percent: (rate: string) => string;
}

export interface TakeHomeContext {
  readonly locale: Locale;
  readonly format: TakeHomeFormats;
  readonly data: TakeHomeData;
  /** The model once loaded, else undefined: only the defaults' result is at hand. */
  readonly calculate: UkCalculate | undefined;
}

interface BreakdownRow {
  /** `gross`, a deduction, or `takeHome`. */
  readonly key: "gross" | DeductionId | "takeHome";
  readonly label: string;
  readonly values: Readonly<Record<PayPeriod, string>>;
}

export type TakeHomeOutcome =
  | { readonly kind: "invalid"; readonly errors: ReadonlyMap<string, string> }
  /** The model has not loaded yet (or failed to). */
  | { readonly kind: "pending" }
  | {
      readonly kind: "ok";
      readonly message: string;
      /** Take-home pay a year, a month and a week; the entered pay's period is the headline. */
      readonly items: readonly {
        readonly key: PayPeriod;
        readonly label: string;
        readonly value: string;
        readonly primary: boolean;
      }[];
      readonly rows: readonly BreakdownRow[];
      readonly notes: readonly { readonly key: string; readonly text: string }[];
    };

const ROW_LABEL: Readonly<Record<DeductionId, UiKey>> = {
  incomeTax: "th.row.incomeTax",
  nationalInsurance: "th.row.nationalInsurance",
  studentLoan: "th.row.studentLoan",
  postgraduateLoan: "th.row.postgraduateLoan",
  pension: "th.row.pension",
};

/** A deduction is listed when it applies to this input, even at 0 (a loan under its threshold). */
function listed(id: DeductionId, input: UkTakeHomeInput): boolean {
  if (id === "studentLoan") return input.studentLoan !== "none";
  if (id === "postgraduateLoan") return input.postgraduateLoan;
  if (id === "pension") return input.pensionPercent > 0;
  return true;
}

/** Validates the draft and, when it is valid and the model (or the defaults' result) is at hand, the results. */
export function evaluate(draft: TakeHomeDraft, context: TakeHomeContext): TakeHomeOutcome {
  const { locale, format, data } = context;
  const input = inputOf(draft);
  const errors = new Map<string, string>();
  for (const issue of validateUkTakeHome(input)) {
    if (issue.key === "pay")
      errors.set(
        "pay",
        issueText(issue, PAY_RULE, locale, format.number, { range: "th.error.pay" }),
      );
    else if (issue.key === "pensionPercent")
      errors.set(
        "pensionPercent",
        issueText(issue, PENSION_RULE, locale, format.number, { range: "th.error.pension" }),
      );
  }
  if (errors.size > 0) return { kind: "invalid", errors };

  let result: UkTakeHomeResult;
  if (context.calculate) result = context.calculate(input);
  else if (sameInput(input, data.seed.input)) result = data.seed.result;
  else return { kind: "pending" };
  if (result.takeHome < 0) {
    errors.set("pensionPercent", t("th.error.exceeds", {}, locale));
    return { kind: "invalid", errors };
  }

  const { periods } = result;
  const money = format.money;
  const valuesOf = (pick: (period: PayPeriod) => number) =>
    Object.fromEntries(PAY_PERIODS.map((period) => [period, money(pick(period))])) as Record<
      PayPeriod,
      string
    >;
  const plan =
    input.studentLoan === "none" ? "" : t(`th.studentLoan.${input.studentLoan}`, {}, locale);
  const rows: BreakdownRow[] = [
    {
      key: "gross",
      label: t("th.row.gross", {}, locale),
      values: valuesOf((p) => periods[p].gross),
    },
    ...DEDUCTIONS.filter((id) => listed(id, input)).map((id) => ({
      key: id,
      label: t(ROW_LABEL[id], { plan }, locale),
      values: valuesOf((p) => periods[p].deductions[id]),
    })),
    {
      key: "takeHome",
      label: t("th.row.takeHome", {}, locale),
      values: valuesOf((p) => periods[p].takeHome),
    },
  ];

  const notes: { key: string; text: string }[] = [
    {
      key: "allowance",
      text: t(
        "th.note.allowance",
        {
          allowance: money(result.personalAllowance),
          taxable: money(result.taxableIncome),
        },
        locale,
      ),
    },
  ];
  if (input.pensionPercent > 0)
    notes.push(
      input.pensionMethod === "net-pay"
        ? {
            key: "pension",
            text: t("th.note.netPay", { amount: money(result.pensionContribution) }, locale),
          }
        : {
            key: "pension",
            text: t(
              "th.note.reliefAtSource",
              {
                amount: money(result.pensionContribution),
                paid: money(periods.year.deductions.pension),
                relief: money(result.pensionRelief),
                rate: format.percent(data.reliefRate),
              },
              locale,
            ),
          },
    );

  return {
    kind: "ok",
    message: t(
      "th.message",
      {
        gross: money(periods.year.gross),
        region: t(`th.region.${input.region}`, {}, locale),
        year: money(periods.year.takeHome),
        month: money(periods.month.takeHome),
        week: money(periods.week.takeHome),
      },
      locale,
    ),
    items: PAY_PERIODS.map((period) => ({
      key: period,
      label: t(`th.result.${period}`, {}, locale),
      value: money(periods[period].takeHome),
      primary: period === input.per,
    })),
    rows,
    notes,
  };
}

/**
 * A long date for "YYYY-MM-DD". Every date on this page is a UK tax or source date, so English
 * writes it the British way ("7 December 2026"); another locale keeps its own style.
 */
export function longDate(date: string, locale: Locale): string {
  const options: Intl.DateTimeFormatOptions = { dateStyle: "long", timeZone: "UTC" };
  const format =
    locale === "en"
      ? new Intl.DateTimeFormat("en-GB", { ...options, numberingSystem: "latn" })
      : contentFormatters(locale).date(options);
  return format.format(new Date(`${date}T00:00:00Z`));
}
