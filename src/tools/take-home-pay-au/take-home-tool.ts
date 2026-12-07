// The Australian take-home pay calculator's state and results: the fragment schema, the field
// choices, and the mapping from the fields to the model's input and from its result to what the
// page shows. No DOM, so it is tested in node. It never imports the model: the island gets the
// result for the defaults from the page (island-data.ts) and loads the model with its rules after
// hydration (src/lib/payroll/load-au.ts), so neither is in the page's initial JS.
import "../../i18n/take-home-au";
import { contentFormatters, type Locale, t, type UiKey } from "../../i18n";
import {
  AU_DEDUCTIONS,
  AU_MAX_PAY,
  AU_PAY_PERIODS,
  AU_PAY_RULE,
  AU_SACRIFICE_RULE,
  type AuDeductionId,
  type AuPayPeriod,
  type AuTakeHomeInput,
  type AuTakeHomeResult,
  validateAuTakeHome,
} from "../../lib/payroll/au-input";
import type { AuCalculate } from "../../lib/payroll/load-au";
import { booleanField, defineUrlState, enumField, numberField } from "../../lib/url-state";
import { issueText, type LoanToolDraft, required } from "../loan-calculator/loan-tool";

export type TakeHomeDraft = LoanToolDraft;

/** Debounce between typing and new results, as on the other finance pages. */
export const DEBOUNCE_MS = 120;
/** Quiet time before the screen-reader status announces the headline figure. */
export const ANNOUNCE_MS = 1000;

/**
 * The defaults, which are the page's worked example (`example` in its en.md; a test checks):
 * $80,000 a year, with no study loan and no salary sacrifice.
 */
export const DEFAULTS = {
  pay: 80_000,
  per: "year",
  studyLoan: false,
  salarySacrifice: 0,
} as const satisfies AuTakeHomeInput;

// --- Fragment ------------------------------------------------------------------------------------

export const FIELDS = {
  pay: numberField({ min: 0, max: AU_MAX_PAY, default: DEFAULTS.pay, step: 0.01 }),
  per: enumField(AU_PAY_PERIODS, DEFAULTS.per),
  studyLoan: booleanField(DEFAULTS.studyLoan),
  salarySacrifice: numberField({
    min: 0,
    max: AU_MAX_PAY,
    default: DEFAULTS.salarySacrifice,
    step: 0.01,
  }),
};

/** State field → fragment key. */
export const STATE_KEYS = {
  pay: "p",
  per: "f",
  studyLoan: "l",
  salarySacrifice: "s",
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
function inputOf(draft: TakeHomeDraft): AuTakeHomeInput {
  const sacrifice = draft["salarySacrifice"];
  return {
    pay: required(draft["pay"]),
    per: choice(AU_PAY_PERIODS, draft["per"], DEFAULTS.per),
    studyLoan: draft["studyLoan"] === true,
    // Optional: an empty field is no salary sacrifice.
    salarySacrifice: sacrifice === null || sacrifice === undefined ? 0 : required(sacrifice),
  };
}

/** The state written to the fragment, from a valid draft. */
export const shareState = (draft: TakeHomeDraft): AuTakeHomeInput => inputOf(draft);

const sameInput = (a: AuTakeHomeInput, b: AuTakeHomeInput): boolean =>
  (Object.keys(a) as (keyof AuTakeHomeInput)[]).every((key) => Object.is(a[key], b[key]));

// --- What the page passes the island ---------------------------------------------------------

interface TakeHomeSource {
  readonly id: string;
  readonly authority: string;
  readonly title: string;
  readonly url: string;
  /** The day the source was read, "YYYY-MM-DD". */
  readonly checked: string;
}

/** Read on the server from the rules, so the island never needs them for its notes or sources. */
export interface TakeHomeData {
  readonly incomeYear: { readonly label: string; readonly from: string; readonly to: string };
  readonly sources: readonly TakeHomeSource[];
  /** Percent strings: "12", "2". */
  readonly superRate: string;
  readonly medicareRate: string;
  /** Dollars. */
  readonly maximumContributionBase: number;
  readonly concessionalCap: number;
  /** The withholding schedule's Medicare thresholds, for the low-income note. */
  readonly medicareNoLevyUpTo: number;
  readonly medicareReducedBelow: number;
  /** The defaults' result, so the server render shows it before the model loads. */
  readonly seed: { readonly input: AuTakeHomeInput; readonly result: AuTakeHomeResult };
}

// --- Results -------------------------------------------------------------------------------------

export interface TakeHomeFormats {
  /** Australian dollars, written so they cannot be read as another dollar. */
  readonly money: (value: number) => string;
  readonly number: (value: number) => string;
  readonly percent: (rate: string) => string;
}

export interface TakeHomeContext {
  readonly locale: Locale;
  readonly format: TakeHomeFormats;
  readonly data: TakeHomeData;
  /** The model once loaded, else undefined: only the defaults' result is at hand. */
  readonly calculate: AuCalculate | undefined;
}

interface BreakdownRow {
  readonly key: "gross" | AuDeductionId | "takeHome";
  readonly label: string;
  readonly values: Readonly<Record<AuPayPeriod, string>>;
}

export type TakeHomeOutcome =
  | { readonly kind: "invalid"; readonly errors: ReadonlyMap<string, string> }
  /** The model has not loaded yet (or failed to). */
  | { readonly kind: "pending" }
  | {
      readonly kind: "ok";
      readonly message: string;
      /** Take-home pay per period; the entered pay's period is the headline. */
      readonly items: readonly {
        readonly key: AuPayPeriod;
        readonly label: string;
        readonly value: string;
        readonly primary: boolean;
      }[];
      readonly rows: readonly BreakdownRow[];
      readonly notes: readonly { readonly key: string; readonly text: string }[];
    };

/** Labels of the shared strings (the UK calculator's) and of this calculator's own. */
const PERIOD_LABEL: Readonly<Record<AuPayPeriod, { per: UiKey; result: UiKey; column: UiKey }>> = {
  year: { per: "th.per.year", result: "th.result.year", column: "th.column.year" },
  month: { per: "th.per.month", result: "th.result.month", column: "th.column.month" },
  fortnight: {
    per: "ta.per.fortnight",
    result: "ta.result.fortnight",
    column: "ta.column.fortnight",
  },
  week: { per: "th.per.week", result: "th.result.week", column: "th.column.week" },
};

export const periodLabel = (period: AuPayPeriod, kind: "per" | "result" | "column") =>
  PERIOD_LABEL[period][kind];

const ROW_LABEL: Readonly<Record<AuDeductionId, UiKey>> = {
  incomeTax: "ta.row.incomeTax",
  medicareLevy: "ta.row.medicareLevy",
  studyLoan: "ta.row.studyLoan",
  salarySacrifice: "ta.row.salarySacrifice",
};

/** A deduction is listed when it applies to this input, even at 0 (a loan under its threshold). */
function listed(id: AuDeductionId, input: AuTakeHomeInput): boolean {
  if (id === "studyLoan") return input.studyLoan;
  if (id === "salarySacrifice") return input.salarySacrifice > 0;
  return true;
}

/** Validates the draft and, when it is valid and the model (or the defaults' result) is at hand, the results. */
export function evaluate(draft: TakeHomeDraft, context: TakeHomeContext): TakeHomeOutcome {
  const { locale, format, data } = context;
  const input = inputOf(draft);
  const errors = new Map<string, string>();
  for (const issue of validateAuTakeHome(input)) {
    if (issue.key === "pay")
      errors.set(
        "pay",
        issueText(issue, AU_PAY_RULE, locale, format.number, { range: "th.error.pay" }),
      );
    else if (issue.key === "salarySacrifice")
      errors.set(
        "salarySacrifice",
        issueText(issue, AU_SACRIFICE_RULE, locale, format.number, {
          range: "th.error.pay",
          exceeds: "ta.error.sacrificeExceeds",
        }),
      );
  }
  if (errors.size > 0) return { kind: "invalid", errors };

  let result: AuTakeHomeResult;
  if (context.calculate) result = context.calculate(input);
  else if (sameInput(input, data.seed.input)) result = data.seed.result;
  else return { kind: "pending" };
  if (result.takeHome < 0) {
    errors.set("salarySacrifice", t("ta.error.exceeds", {}, locale));
    return { kind: "invalid", errors };
  }

  const { periods } = result;
  const money = format.money;
  const valuesOf = (pick: (period: AuPayPeriod) => number) =>
    Object.fromEntries(AU_PAY_PERIODS.map((period) => [period, money(pick(period))])) as Record<
      AuPayPeriod,
      string
    >;
  const rows: BreakdownRow[] = [
    {
      key: "gross",
      label: t("th.row.gross", {}, locale),
      values: valuesOf((p) => periods[p].gross),
    },
    ...AU_DEDUCTIONS.filter((id) => listed(id, input)).map((id) => ({
      key: id,
      label: t(ROW_LABEL[id], {}, locale),
      values: valuesOf((p) => periods[p].deductions[id]),
    })),
    {
      key: "takeHome",
      label: t("th.row.takeHome", {}, locale),
      values: valuesOf((p) => periods[p].takeHome),
    },
  ];

  const notes: { key: string; text: string }[] = [
    // No tax before the offset leaves nothing for it to reduce, so the plain note applies.
    result.lowIncomeTaxOffset > 0 && result.taxBeforeOffset > 0
      ? {
          key: "tax",
          text: t(
            // The offset is not refundable: one at least as large as the tax leaves no tax at all.
            result.lowIncomeTaxOffset >= result.taxBeforeOffset
              ? "ta.note.offsetNil"
              : "ta.note.offset",
            {
              taxable: money(result.taxableIncome),
              before: money(result.taxBeforeOffset),
              offset: money(result.lowIncomeTaxOffset),
              tax: money(periods.year.deductions.incomeTax),
            },
            locale,
          ),
        }
      : {
          key: "tax",
          text: t(
            "ta.note.tax",
            {
              taxable: money(result.taxableIncome),
              tax: money(periods.year.deductions.incomeTax),
            },
            locale,
          ),
        },
  ];
  if (result.taxableIncome < data.medicareReducedBelow)
    notes.push({
      key: "medicare",
      text: t(
        "ta.note.medicare",
        {
          year: data.incomeYear.label,
          rate: format.percent(data.medicareRate),
          from: longDate(data.incomeYear.from, locale),
          none: money(data.medicareNoLevyUpTo),
          below: money(data.medicareReducedBelow),
        },
        locale,
      ),
    });
  if (input.salarySacrifice > 0)
    notes.push({
      key: "sacrifice",
      text: t(
        "ta.note.sacrifice",
        {
          amount: money(periods.year.deductions.salarySacrifice),
          taxable: money(result.taxableIncome),
        },
        locale,
      ),
    });
  notes.push({
    key: "super",
    text: t(
      // Above the maximum contribution base the guarantee stops growing with pay.
      result.gross > data.maximumContributionBase ? "ta.note.superCapped" : "ta.note.super",
      { amount: money(result.superGuarantee), rate: format.percent(data.superRate) },
      locale,
    ),
  });
  if (result.gross > data.maximumContributionBase)
    notes.push({
      key: "superMax",
      text: t("ta.note.superMax", { base: money(data.maximumContributionBase) }, locale),
    });
  if (result.concessionalContributions > data.concessionalCap)
    notes.push({
      key: "cap",
      text: t(
        "ta.note.cap",
        {
          total: money(result.concessionalContributions),
          year: data.incomeYear.label,
          cap: money(data.concessionalCap),
        },
        locale,
      ),
    });

  return {
    kind: "ok",
    message: t(
      "ta.message",
      {
        gross: money(periods.year.gross),
        year: money(periods.year.takeHome),
        month: money(periods.month.takeHome),
        fortnight: money(periods.fortnight.takeHome),
        week: money(periods.week.takeHome),
      },
      locale,
    ),
    items: AU_PAY_PERIODS.map((period) => ({
      key: period,
      label: t(periodLabel(period, "result"), {}, locale),
      value: money(periods[period].takeHome),
      primary: period === input.per,
    })),
    rows,
    notes,
  };
}

/**
 * Australian dollars as "A$80,000.00", in English whatever the visitor's locale: a bare "$" could
 * be read as US dollars, and the same text on the server and after hydration means no flash.
 */
export function audFormat(decimals: 0 | 2 = 2): (value: number) => string {
  return contentFormatters("en").number({
    style: "currency",
    currency: "AUD",
    currencyDisplay: "symbol",
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  }).format;
}

/**
 * A long date for "YYYY-MM-DD". Every date on this page is an Australian income-year or source
 * date, so English writes it the Australian way ("1 July 2026"); another locale keeps its own.
 */
export function longDate(date: string, locale: Locale): string {
  const options: Intl.DateTimeFormatOptions = { dateStyle: "long", timeZone: "UTC" };
  const format =
    locale === "en"
      ? new Intl.DateTimeFormat("en-AU", { ...options, numberingSystem: "latn" })
      : contentFormatters(locale).date(options);
  return format.format(new Date(`${date}T00:00:00Z`));
}
