// The age calculator's page state: the two date fields and their share-link keys, the check of
// each with its message, and the age as the island and the worked example show it.
import "../../i18n/age";
import { type Locale, t, type UiKey } from "../../i18n";
import { type Age, ageOn } from "../../lib/time/age";
import {
  type CivilDate,
  compareDates,
  fromEpochDay,
  MAX_YEAR,
  MIN_YEAR,
  parseIsoDate,
} from "../../lib/time/date";
import { defineUrlState, stringField } from "../../lib/url-state";

export const STATE_KEYS = { birth: "b", on: "a" } as const;

/** The date of birth the page opens with; "Age on" opens empty, which means today. */
const DEFAULT_BIRTH = "1990-05-15";

/** The range a date input accepts, as its `min` and `max` attributes. */
export const DATE_MIN = `${String(MIN_YEAR).padStart(4, "0")}-01-01`;
export const DATE_MAX = `${MAX_YEAR}-12-31`;

const FIELDS = {
  birth: stringField({ default: DEFAULT_BIRTH, maxLength: 10 }),
  on: stringField({ default: "", maxLength: 10 }),
};

export const codec = defineUrlState(FIELDS, { stateKeys: STATE_KEYS, sensitiveKeys: [] });

/** What the form holds: each date as its input writes it, `YYYY-MM-DD` or empty. */
export interface AgeDraft {
  readonly birth: string;
  readonly on: string;
}

export const defaultDraft = (): AgeDraft => ({ birth: DEFAULT_BIRTH, on: "" });

/** The age as the page shows it. */
export interface AgeView {
  readonly age: string;
  readonly counted: string;
  readonly totalMonths: string;
  readonly totalWeeks: string;
  readonly totalDays: string;
  readonly nextDate: string;
  readonly nextDetail: string;
  /** Set when the date counted to is a birthday. */
  readonly birthday: string | null;
  readonly born: string;
}

export type AgeOutcome =
  | { readonly ok: true; readonly age: Age; readonly view: AgeView }
  /** "Age on" is empty and today's date is not known yet (before the island mounts). */
  | { readonly ok: "pending" }
  | { readonly ok: false; readonly errors: ReadonlyMap<keyof AgeDraft, string> };

const numbers = (locale: Locale) => new Intl.NumberFormat(locale, { numberingSystem: "latn" });

type Unit = "year" | "month" | "week" | "day";
function count(unit: Unit, value: number, locale: Locale): string {
  const rule = new Intl.PluralRules(locale).select(value) === "one" ? "one" : "other";
  return t(`ag.${unit}.${rule}` as UiKey, { count: numbers(locale).format(value) }, locale);
}

/** A calendar date as a UTC instant, so formatting never shifts it to another day. */
function instant({ year, month, day }: CivilDate): Date {
  const date = new Date(0);
  date.setUTCFullYear(year, month - 1, day);
  return date;
}

/** A date with the month as a word, so no reader takes 03/04 the wrong way round. */
export function dateText(date: CivilDate, locale: Locale, weekday = false): string {
  return new Intl.DateTimeFormat(locale, {
    timeZone: "UTC",
    numberingSystem: "latn",
    year: "numeric",
    month: "long",
    day: "numeric",
    ...(weekday ? { weekday: "long" } : {}),
  }).format(instant(date));
}

/** An ISO weekday (1 Monday … 7 Sunday) as a word; 5 January 1970 was a Monday. */
export function weekdayText(isoWeekday: number, locale: Locale): string {
  return new Intl.DateTimeFormat(locale, { timeZone: "UTC", weekday: "long" }).format(
    instant(fromEpochDay(3 + isoWeekday)),
  );
}

export function ageView(age: Age, on: CivilDate, locale: Locale): AgeView {
  const { years, months, days } = age.span;
  const pair = (first: string, second: string) => t("ag.pair", { first, second }, locale);
  return {
    age: t(
      "ag.span",
      {
        years: count("year", years, locale),
        months: count("month", months, locale),
        days: count("day", days, locale),
      },
      locale,
    ),
    counted: t("ag.counted", { date: dateText(on, locale, true) }, locale),
    totalMonths: pair(count("month", age.totalMonths, locale), count("day", days, locale)),
    totalWeeks: pair(count("week", age.totalWeeks, locale), count("day", age.weekDays, locale)),
    totalDays: count("day", age.totalDays, locale),
    nextDate: dateText(age.next.date, locale, true),
    nextDetail: t(
      age.next.daysUntil === 1 ? "ag.next.detail.one" : "ag.next.detail.other",
      { count: numbers(locale).format(age.next.daysUntil), age: age.next.age },
      locale,
    ),
    birthday: age.birthday
      ? t("ag.birthday", { date: dateText(on, locale), age: age.span.years }, locale)
      : null,
    born: weekdayText(age.birthWeekday, locale),
  };
}

/** Checks the draft; `today` is the visitor's date, or null before the island mounts. */
export function evaluate(draft: AgeDraft, today: CivilDate | null, locale: Locale): AgeOutcome {
  const errors = new Map<keyof AgeDraft, string>();
  const birth = parseIsoDate(draft.birth);
  if (!birth) errors.set("birth", t("ag.error.birth", {}, locale));
  const chosen = draft.on.trim() === "" ? null : parseIsoDate(draft.on);
  if (draft.on.trim() !== "" && !chosen) errors.set("on", t("ag.error.on", {}, locale));
  if (errors.size > 0 || !birth) return { ok: false, errors };
  const on = chosen ?? today;
  if (!on) return { ok: "pending" };
  if (compareDates(on, birth) < 0) {
    if (chosen) errors.set("on", t("ag.error.order", {}, locale));
    else errors.set("birth", t("ag.error.future", {}, locale));
    return { ok: false, errors };
  }
  const age = ageOn(birth, on);
  return { ok: true, age, view: ageView(age, on, locale) };
}

/**
 * The draft in a shared link; `invalid` when the link held a value that is not allowed. The codec
 * checks a date's length only, so a value that is not a real date is replaced here (the date of
 * birth with its default, Age on with empty) and counted as a link issue, as a date input would
 * show it blank.
 */
export function readFragment(hash: string): { draft: AgeDraft; invalid: boolean } {
  const { state, issues } = codec.decode(hash);
  const birthOk = parseIsoDate(state.birth) !== null;
  const onOk = state.on === "" || parseIsoDate(state.on) !== null;
  return {
    draft: { birth: birthOk ? state.birth : DEFAULT_BIRTH, on: onOk ? state.on : "" },
    invalid: issues.length > 0 || !birthOk || !onOk,
  };
}
