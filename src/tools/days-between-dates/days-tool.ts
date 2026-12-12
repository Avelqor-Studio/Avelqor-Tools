// The days between dates calculator's page state: the two dates, "count both dates" and their
// share-link keys, the check of each date with its message, and the count as the island and the
// worked example show it.
import "../../i18n/days-between";
import { type Locale, t, type UiKey } from "../../i18n";
import {
  addDays,
  type CivilDate,
  compareDates,
  type DateSpan,
  daysBetween,
  parseIsoDate,
  spanBetween,
  weekdaysBetween,
} from "../../lib/time/date";
import { dateText } from "../../lib/time/format";
import { booleanField, defineUrlState, stringField } from "../../lib/url-state";

export const STATE_KEYS = { start: "s", end: "e", both: "b" } as const;

/** The dates the page opens with: fixed, so the page never depends on the day it was built. */
const DEFAULT_START = "2027-01-15";
const DEFAULT_END = "2027-09-30";

const FIELDS = {
  start: stringField({ default: DEFAULT_START, maxLength: 10 }),
  end: stringField({ default: DEFAULT_END, maxLength: 10 }),
  both: booleanField(false),
};

export const codec = defineUrlState(FIELDS, { stateKeys: STATE_KEYS, sensitiveKeys: [] });

/** What the form holds: each date as its input writes it, `YYYY-MM-DD` or empty. */
export interface DaysDraft {
  readonly start: string;
  readonly end: string;
  readonly both: boolean;
}

export const defaultDraft = (): DaysDraft => ({
  start: DEFAULT_START,
  end: DEFAULT_END,
  both: false,
});

/** The count between two dates. */
export interface DaysCount {
  /** The earlier and the later date: the dates as entered, swapped if the end came first. */
  readonly from: CivilDate;
  readonly to: CivilDate;
  readonly swapped: boolean;
  readonly both: boolean;
  readonly days: number;
  readonly weeks: number;
  readonly weekDays: number;
  readonly span: DateSpan;
  readonly weekdays: number;
}

/**
 * The days from one date to another. The earlier date is day 0 and is not counted; the later
 * date is. Counting both dates counts the earlier date too: the days, weeks and weekdays run from
 * the day before it, and the span runs to the day after the later date, so a whole calendar
 * month or year (March 1 to March 31) comes out whole. Counted from the day before, it would be
 * anchored on that day, and a month from the 28th, 29th or 30th would come out short.
 */
export function countDays(start: CivilDate, end: CivilDate, both: boolean): DaysCount {
  const swapped = compareDates(end, start) < 0;
  const from = swapped ? end : start;
  const to = swapped ? start : end;
  const first = both ? addDays(from, -1) : from;
  const days = daysBetween(first, to);
  return {
    from,
    to,
    swapped,
    both,
    days,
    weeks: Math.floor(days / 7),
    weekDays: days % 7,
    span: both ? spanBetween(from, addDays(to, 1)) : spanBetween(from, to),
    weekdays: weekdaysBetween(first, to),
  };
}

/** The count as the page shows it. */
export interface DaysView {
  readonly days: string;
  readonly range: string;
  readonly weeks: string;
  readonly span: string;
  readonly weekdays: string;
  /** Set when the end date came before the start date. */
  readonly swapped: string | null;
}

export type DaysOutcome =
  | { readonly ok: true; readonly count: DaysCount; readonly view: DaysView }
  | { readonly ok: false; readonly errors: ReadonlyMap<"start" | "end", string> };

const numbers = (locale: Locale) => new Intl.NumberFormat(locale, { numberingSystem: "latn" });

type Unit = "year" | "month" | "week" | "day" | "weekday";
function amount(unit: Unit, value: number, locale: Locale): string {
  const rule = new Intl.PluralRules(locale).select(value) === "one" ? "one" : "other";
  return t(`db.${unit}.${rule}` as UiKey, { count: numbers(locale).format(value) }, locale);
}

export function daysView(count: DaysCount, locale: Locale): DaysView {
  const start = dateText(count.from, locale, true);
  const end = dateText(count.to, locale, true);
  const { years, months, days } = count.span;
  return {
    days: amount("day", count.days, locale),
    range: t(count.both ? "db.range.both" : "db.range", { start, end }, locale),
    weeks: t(
      "db.pair",
      {
        first: amount("week", count.weeks, locale),
        second: amount("day", count.weekDays, locale),
      },
      locale,
    ),
    span: t(
      "db.span",
      {
        years: amount("year", years, locale),
        months: amount("month", months, locale),
        days: amount("day", days, locale),
      },
      locale,
    ),
    weekdays: amount("weekday", count.weekdays, locale),
    swapped: count.swapped
      ? t(
          "db.swapped",
          { start: dateText(count.from, locale), end: dateText(count.to, locale) },
          locale,
        )
      : null,
  };
}

export function evaluate(draft: DaysDraft, locale: Locale): DaysOutcome {
  const errors = new Map<"start" | "end", string>();
  const start = parseIsoDate(draft.start);
  const end = parseIsoDate(draft.end);
  if (!start) errors.set("start", t("db.error.start", {}, locale));
  if (!end) errors.set("end", t("db.error.end", {}, locale));
  if (!start || !end) return { ok: false, errors };
  const count = countDays(start, end, draft.both);
  return { ok: true, count, view: daysView(count, locale) };
}

/**
 * The draft in a shared link; `invalid` when the link held a value that is not allowed. The codec
 * checks a date's length only, so a value that is not a real date is replaced with its default
 * here and counted as a link issue, as a date input would show it blank.
 */
export function readFragment(hash: string): { draft: DaysDraft; invalid: boolean } {
  const { state, issues } = codec.decode(hash);
  const startOk = parseIsoDate(state.start) !== null;
  const endOk = parseIsoDate(state.end) !== null;
  return {
    draft: {
      start: startOk ? state.start : DEFAULT_START,
      end: endOk ? state.end : DEFAULT_END,
      both: state.both,
    },
    invalid: issues.length > 0 || !startOk || !endOk,
  };
}
