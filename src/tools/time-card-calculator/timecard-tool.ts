// The time card page's state: the fragment schema, the fields and the mapping from the fields to
// the time card model (src/lib/time/timecard.ts) and its results. No DOM, so it is tested in node.
import "../../i18n/timecard";
import { type Locale, t, type UiKey } from "../../i18n";
import { CURRENCY_CODES } from "../../lib/finance/currency";
import {
  BREAK_RULE,
  calculateTimeCard,
  DAYS,
  type DayInput,
  decimalHours,
  MAX_RATE,
  MULTIPLIER_RULE,
  parseClock,
  type RoundingStep,
  rateRule,
  THRESHOLD_RULE,
  type TimeCardInput,
  type TimeCardIssue,
  type TimeCardResult,
  validateTimeCard,
} from "../../lib/time/timecard";
import {
  defineUrlState,
  enumField,
  type Fields,
  numberField,
  stringField,
  type UrlStateCodec,
} from "../../lib/url-state";
import type { DraftValue, LoanToolDraft, SummaryItem } from "../loan-calculator/loan-tool";

export type TimeCardDraft = LoanToolDraft;

/** Debounce between typing and new results, as on the other calculators. */
export const DEBOUNCE_MS = 120;
/** Quiet time before the screen-reader status announces the total. */
export const ANNOUNCE_MS = 1000;

/** The day indexes, Monday (0) to Sunday (6). */
export const DAY_INDEXES = Array.from({ length: DAYS }, (_, index) => index);

/**
 * The page's defaults: its worked example. Monday to Friday 08:00 to 17:00 with a 30-minute
 * unpaid break, the weekend off, $20.00 an hour, overtime after 40 hours at 1.5 times.
 */
const DEFAULTS = {
  start: "08:00",
  end: "17:00",
  breakMinutes: 30,
  workdays: 5,
  rate: 20,
  threshold: 40,
  multiplier: 1.5,
} as const;

/** The rounding steps as the select and the fragment write them. */
export const ROUNDING_VALUES = [
  "0",
  "5",
  "6",
  "15",
] as const satisfies readonly `${RoundingStep}`[];

/** A clock time in the fragment: "HH:MM" or empty for a day off. */
const clock = (value: string) => stringField({ maxLength: 5, default: value });

const FIELDS: Fields = {
  ...Object.fromEntries(
    DAY_INDEXES.flatMap((day) => {
      const work = day < DEFAULTS.workdays;
      return [
        [`start${day}`, clock(work ? DEFAULTS.start : "")],
        [`end${day}`, clock(work ? DEFAULTS.end : "")],
        [
          `break${day}`,
          numberField({
            min: BREAK_RULE.min,
            max: BREAK_RULE.max,
            step: 1,
            default: work ? DEFAULTS.breakMinutes : 0,
          }),
        ],
      ];
    }),
  ),
  rounding: enumField(ROUNDING_VALUES, "0"),
  rate: numberField({ min: 0, max: MAX_RATE, step: 0.001, default: DEFAULTS.rate }),
  // `auto`: the visitor's locale picks the currency.
  currency: enumField(["auto", ...CURRENCY_CODES], "auto"),
  threshold: numberField({
    min: THRESHOLD_RULE.min,
    max: THRESHOLD_RULE.max,
    step: 0.01,
    default: DEFAULTS.threshold,
  }),
  multiplier: numberField({
    min: MULTIPLIER_RULE.min,
    max: MULTIPLIER_RULE.max,
    step: 0.01,
    default: DEFAULTS.multiplier,
  }),
};

/** State field → fragment key: `s0`…`s6` starts, `e0`…`e6` ends, `b0`…`b6` breaks. */
export const STATE_KEYS: Readonly<Record<string, string>> = {
  ...Object.fromEntries(
    DAY_INDEXES.flatMap((day) => [
      [`start${day}`, `s${day}`],
      [`end${day}`, `e${day}`],
      [`break${day}`, `b${day}`],
    ]),
  ),
  rounding: "n",
  rate: "r",
  currency: "c",
  threshold: "h",
  multiplier: "x",
};

/**
 * A codec whose links carry every input, so a later change of a default can't change an old
 * link's result. The default state is still an empty fragment, and reading is the plain codec's.
 * The encoder's copy of the fields has defaults no valid input has (a number one step below its
 * minimum, a time of "-"), so it writes each of them. The rounding choice is written once it is
 * not its default, no rounding.
 */
function everyInputCodec(): UrlStateCodec<Fields> {
  const meta = { stateKeys: STATE_KEYS, sensitiveKeys: [] };
  const codec = defineUrlState(FIELDS, meta);
  const every = defineUrlState(
    Object.fromEntries(
      Object.entries(FIELDS).map(([name, field]) => {
        if (field.type === "number") {
          const below = field.min - field.step;
          return [name, { ...field, min: below, default: below }];
        }
        if (field.type === "string") return [name, { ...field, default: "-" }];
        return [name, field];
      }),
    ),
    meta,
  );
  return {
    ...codec,
    encode: (state, options) =>
      codec.encode(state, options) === "" ? "" : every.encode(state, options),
  };
}

export const codec = everyInputCodec();

/**
 * Reads a fragment. The codec checks a time's length only, so a start or end that is not empty
 * and not a time ("8am") is replaced with its default here and counted as a link issue, like any
 * other invalid value.
 */
export function readFragment(hash: string): { state: TimeCardDraft; invalid: boolean } {
  const { state, issues } = codec.decode(hash);
  const draft = { ...state } as TimeCardDraft;
  let invalid = issues.length > 0;
  for (const day of DAY_INDEXES) {
    for (const key of [`start${day}`, `end${day}`]) {
      const value = clockValue(draft[key]);
      if (value !== "" && parseClock(value) === null) {
        draft[key] = codec.defaults[key] as string;
        invalid = true;
      }
    }
  }
  return { state: draft, invalid };
}

/** Formatting for the results, in the island's locale and currency. */
export interface TimeCardFormats {
  /** In the currency, with its ISO 4217 minor unit. */
  readonly money: (value: number) => string;
  readonly number: (value: number) => string;
  /** Decimal hours, always 2 decimals. */
  readonly hours: (value: number) => string;
}

interface TimeCardContext {
  readonly currency: string;
  readonly locale: Locale;
  readonly format: TimeCardFormats;
}

interface DayRow {
  readonly day: number;
  readonly label: string;
  /** "8 h 30 min", or the day-off word. */
  readonly hours: string;
  /** "8.50", or empty on a day off. */
  readonly decimal: string;
}

export type TimeCardOutcome =
  | { readonly ok: false; readonly errors: ReadonlyMap<string, string> }
  | {
      readonly ok: true;
      readonly items: readonly SummaryItem[];
      readonly rows: readonly DayRow[];
      readonly total: { readonly hours: string; readonly decimal: string };
    };

/** The text of a time field: "HH:MM" or empty. */
export const clockValue = (value: DraftValue | undefined): string =>
  typeof value === "string" ? value : "";

/** A number field's value, or null while it is empty. */
export const numberValue = (value: DraftValue | undefined): number | null =>
  typeof value === "number" ? value : null;

/** A time as minutes, null when empty, NaN when it is not a time (reported as `range`). */
function minutesOf(value: DraftValue | undefined): number | null {
  const text = clockValue(value);
  if (text === "") return null;
  return parseClock(text) ?? Number.NaN;
}

/** The model's input from the fields. An empty or zero rate leaves pay out. */
export function toInput(draft: TimeCardDraft, currency: string): TimeCardInput {
  const days = DAY_INDEXES.map(
    (day): DayInput => ({
      start: minutesOf(draft[`start${day}`]),
      end: minutesOf(draft[`end${day}`]),
      breakMinutes: numberValue(draft[`break${day}`]) ?? 0,
    }),
  );
  const rate = numberValue(draft["rate"]);
  const rounding = Number(draft["rounding"] ?? "0") as RoundingStep;
  return {
    days,
    rounding,
    threshold: numberValue(draft["threshold"]) ?? Number.NaN,
    multiplier: numberValue(draft["multiplier"]) ?? Number.NaN,
    rate: rate === null || rate === 0 ? null : rate,
    currency,
  };
}

/** The draft key a model issue belongs to: `start.0` is the `start0` field. */
const fieldKey = (issue: TimeCardIssue): string => issue.key.replace(".", "");

/** "8 h 30 min" for 510 minutes, "8 h" for 480. */
function hoursText(minutes: number, locale: Locale, format: TimeCardFormats): string {
  const hours = format.number(Math.floor(minutes / 60));
  if (minutes % 60 === 0) return t("tc.h", { hours }, locale);
  return t("tc.hm", { hours, minutes: format.number(minutes % 60) }, locale);
}

/** The inline error for an issue. */
function errorText(
  issue: TimeCardIssue,
  currency: string,
  locale: Locale,
  format: TimeCardFormats,
): string {
  const range = (min: number, max: number) => ({
    min: format.number(min),
    max: format.number(max),
  });
  switch (issue.code) {
    case "pair":
      return t("tc.error.pair", {}, locale);
    case "same":
      return t("tc.error.same", {}, locale);
    case "break":
      return t("tc.error.break", {}, locale);
    case "number":
      return t("ln.error.number", {}, locale);
    case "choice":
      return t("ln.error.choice", {}, locale);
    default:
      break;
  }
  if (issue.key.startsWith("start") || issue.key.startsWith("end")) {
    return t("tc.error.time", {}, locale);
  }
  if (issue.key.startsWith("break")) {
    return t("tc.error.whole", range(BREAK_RULE.min, BREAK_RULE.max), locale);
  }
  const rule =
    issue.key === "rate"
      ? rateRule(currency)
      : issue.key === "threshold"
        ? THRESHOLD_RULE
        : MULTIPLIER_RULE;
  if (issue.code === "decimals") {
    return t("ln.error.decimals", { decimals: rule.decimals ?? 0 }, locale);
  }
  return t("ln.error.range", range(rule.min, rule.max), locale);
}

const hourItem = (
  key: string,
  label: UiKey,
  note: UiKey,
  minutes: number,
  locale: Locale,
  format: TimeCardFormats,
  primary = false,
): SummaryItem => ({
  key,
  label: t(label, {}, locale),
  value: hoursText(minutes, locale, format),
  note: t(note, { decimal: format.hours(decimalHours(minutes)) }, locale),
  ...(primary ? { primary } : {}),
});

/** The result items, the total first. */
function items(result: TimeCardResult, locale: Locale, format: TimeCardFormats): SummaryItem[] {
  const list: SummaryItem[] = [
    hourItem(
      "total",
      "tc.result.total",
      "tc.note.total",
      result.totalMinutes,
      locale,
      format,
      true,
    ),
    hourItem(
      "regular",
      "tc.result.regular",
      "tc.note.regular",
      result.regularMinutes,
      locale,
      format,
    ),
    hourItem(
      "overtime",
      "tc.result.overtime",
      "tc.note.overtime",
      result.overtimeMinutes,
      locale,
      format,
    ),
  ];
  if (result.pay !== null) {
    list.push(
      {
        key: "regularPay",
        label: t("tc.result.regularPay", {}, locale),
        value: format.money(result.pay.regular),
      },
      {
        key: "overtimePay",
        label: t("tc.result.overtimePay", {}, locale),
        value: format.money(result.pay.overtime),
        note: t("tc.note.overtimePay", { rate: format.money(result.pay.overtimeRate) }, locale),
      },
      {
        key: "totalPay",
        label: t("tc.result.totalPay", {}, locale),
        value: format.money(result.pay.total),
        note: t("tc.note.totalPay", {}, locale),
      },
    );
  }
  return list;
}

/** Remembers the last result, so a change of formatting alone doesn't run the model again. */
function lastResult(): (input: TimeCardInput) => TimeCardResult {
  let lastKey: string | undefined;
  let last: TimeCardResult | undefined;
  return (input) => {
    const key = JSON.stringify(input);
    if (key !== lastKey || last === undefined) {
      last = calculateTimeCard(input);
      lastKey = key;
    }
    return last;
  };
}

/** Validates the draft and, when it is valid, computes the results. */
export function timeCardEvaluator(): (
  draft: TimeCardDraft,
  context: TimeCardContext,
) => TimeCardOutcome {
  const calculate = lastResult();
  return (draft, { currency, locale, format }) => {
    const input = toInput(draft, currency);
    const issues = validateTimeCard(input);
    if (issues.length > 0) {
      return {
        ok: false,
        errors: new Map(
          issues.map((issue) => [fieldKey(issue), errorText(issue, currency, locale, format)]),
        ),
      };
    }
    const result = calculate(input);
    const off = t("tc.table.off", {}, locale);
    return {
      ok: true,
      items: items(result, locale, format),
      rows: result.days.map((day, index) => ({
        day: index,
        label: t(`tc.day.${index}` as UiKey, {}, locale),
        hours: day.worked ? hoursText(day.minutes, locale, format) : off,
        decimal: day.worked ? format.hours(decimalHours(day.minutes)) : "",
      })),
      total: {
        hours: hoursText(result.totalMinutes, locale, format),
        decimal: format.hours(decimalHours(result.totalMinutes)),
      },
    };
  };
}
