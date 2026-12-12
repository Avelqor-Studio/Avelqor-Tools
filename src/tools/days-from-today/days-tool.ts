// The days from today calculator's page state: the start date (empty means today), the direction,
// the number of days and "weekdays only", their share-link keys, the check of each field with its
// message, and the date as the island and the worked example show it.
import "../../i18n/days-from-today";
import { type Locale, t, type UiKey } from "../../i18n";
import {
  addDays,
  addWeekdays,
  type CivilDate,
  daysBetween,
  MAX_YEAR,
  MIN_YEAR,
  parseIsoDate,
  toEpochDay,
} from "../../lib/time/date";
import { dateText } from "../../lib/time/format";
import {
  booleanField,
  defineUrlState,
  enumField,
  numberField,
  stringField,
} from "../../lib/url-state";

export const STATE_KEYS = { start: "s", direction: "d", days: "n", weekdays: "w" } as const;

const DIRECTIONS = ["add", "subtract"] as const;
export type Direction = (typeof DIRECTIONS)[number];

/** The most days a date in years 1 to 9999 can move: from January 1, 1 to December 31, 9999. */
export const MAX_DAYS =
  toEpochDay({ year: MAX_YEAR, month: 12, day: 31 }) -
  toEpochDay({ year: MIN_YEAR, month: 1, day: 1 });

/** The number the page opens with, and the quick picks. */
const DEFAULT_DAYS = 90;
export const QUICK_PICKS = [30, 60, 90] as const;

const FIELDS = {
  start: stringField({ default: "", maxLength: 10 }),
  direction: enumField(DIRECTIONS, "add"),
  days: numberField({ default: DEFAULT_DAYS, min: 0, max: MAX_DAYS, step: 1 }),
  weekdays: booleanField(false),
};

export const codec = defineUrlState(FIELDS, { stateKeys: STATE_KEYS, sensitiveKeys: [] });

/** What the form holds: the date as its input writes it, `YYYY-MM-DD` or empty for today; the
 * number is `null` while its field is empty or not a number. */
export interface DaysDraft {
  readonly start: string;
  readonly direction: Direction;
  readonly days: number | null;
  readonly weekdays: boolean;
}

export const defaultDraft = (): DaysDraft => ({
  start: "",
  direction: "add",
  days: DEFAULT_DAYS,
  weekdays: false,
});

/** A date moved by a number of days or weekdays. */
export interface DateMove {
  readonly start: CivilDate;
  readonly date: CivilDate;
  readonly direction: Direction;
  readonly count: number;
  readonly weekdays: boolean;
  /** The calendar days from the start date to the date, never negative. */
  readonly days: number;
}

/**
 * The date `count` days, or weekdays, after the start date, or before it. Calendar days count
 * the start date as day 0, so 1 day from today is tomorrow. Weekdays never count the start date:
 * the date is the `count`th Monday to Friday after (or before) it, so from a Saturday, 1 weekday
 * later is the Monday. Null when the date would fall outside years 1 to 9999.
 */
export function moveDate(
  start: CivilDate,
  count: number,
  direction: Direction,
  weekdays: boolean,
): DateMove | null {
  const sign = direction === "add" ? 1 : -1;
  const date = weekdays ? addWeekdays(start, count, sign) : addDays(start, sign * count);
  if (date.year < MIN_YEAR || date.year > MAX_YEAR) return null;
  return { start, date, direction, count, weekdays, days: Math.abs(daysBetween(start, date)) };
}

/** The date as the page shows it. */
export interface DaysView {
  readonly date: string;
  /** The number moved by: "90 days" or "90 weekdays". */
  readonly count: string;
  /** "90 days after Friday, January 15, 2027." */
  readonly from: string;
  readonly days: string;
  readonly weeks: string;
}

type Field = "start" | "days";

export type DaysOutcome =
  | { readonly ok: true; readonly move: DateMove; readonly view: DaysView }
  /** The start date is empty and today's date is not known yet (before the island mounts). */
  | { readonly ok: "pending" }
  | { readonly ok: false; readonly errors: ReadonlyMap<Field, string> };

const numbers = (locale: Locale) => new Intl.NumberFormat(locale, { numberingSystem: "latn" });

type Unit = "day" | "week" | "weekday";
function amount(unit: Unit, value: number, locale: Locale): string {
  const rule = new Intl.PluralRules(locale).select(value) === "one" ? "one" : "other";
  return t(`df.${unit}.${rule}` as UiKey, { count: numbers(locale).format(value) }, locale);
}

/** A number of days in words: "1 day", "90 days". */
export const daysText = (value: number, locale: Locale): string => amount("day", value, locale);

/** `today`: the start date was left empty, so it is today's date. */
export function daysView(move: DateMove, today: boolean, locale: Locale): DaysView {
  const key = `df.${move.direction === "add" ? "after" : "before"}${today ? ".today" : ""}`;
  const count = amount(move.weekdays ? "weekday" : "day", move.count, locale);
  return {
    date: dateText(move.date, locale, true),
    count,
    from: t(key as UiKey, { count, start: dateText(move.start, locale, true) }, locale),
    days: amount("day", move.days, locale),
    weeks: t(
      "df.pair",
      {
        first: amount("week", Math.floor(move.days / 7), locale),
        second: amount("day", move.days % 7, locale),
      },
      locale,
    ),
  };
}

const wholeDays = (value: number | null): value is number =>
  value !== null && Number.isInteger(value) && value >= 0 && value <= MAX_DAYS;

/** Checks the draft; `today` is the visitor's date, or null before the island mounts. */
export function evaluate(draft: DaysDraft, today: CivilDate | null, locale: Locale): DaysOutcome {
  const errors = new Map<Field, string>();
  const empty = draft.start.trim() === "";
  const chosen = empty ? null : parseIsoDate(draft.start);
  if (!empty && !chosen) errors.set("start", t("df.error.start", {}, locale));
  if (!wholeDays(draft.days)) {
    errors.set("days", t("df.error.days", { max: numbers(locale).format(MAX_DAYS) }, locale));
  }
  if (errors.size > 0 || !wholeDays(draft.days)) return { ok: false, errors };
  const start = chosen ?? today;
  if (!start) return { ok: "pending" };
  const move = moveDate(start, draft.days, draft.direction, draft.weekdays);
  if (!move) {
    errors.set("days", t("df.error.range", {}, locale));
    return { ok: false, errors };
  }
  return { ok: true, move, view: daysView(move, empty, locale) };
}

/**
 * The draft in a shared link; `invalid` when the link held a value that is not allowed. The codec
 * checks the date's length only, so a value that is not a real date is replaced with empty (today)
 * and counted as a link issue, as a date input would show it blank.
 */
export function readFragment(hash: string): { draft: DaysDraft; invalid: boolean } {
  const { state, issues } = codec.decode(hash);
  const startOk = state.start === "" || parseIsoDate(state.start) !== null;
  return {
    draft: {
      start: startOk ? state.start : "",
      direction: state.direction,
      days: state.days,
      weekdays: state.weekdays,
    },
    invalid: issues.length > 0 || !startOk,
  };
}
