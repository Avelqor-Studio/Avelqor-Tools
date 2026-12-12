// Calendar dates as the date tools show them: in words, with Western digits, never shifted to
// another day by the visitor's time zone.
import { type CivilDate, fromEpochDay, MAX_YEAR, MIN_YEAR } from "./date";

/** The range a date input accepts, as its `min` and `max` attributes. */
export const DATE_MIN = `${String(MIN_YEAR).padStart(4, "0")}-01-01`;
export const DATE_MAX = `${MAX_YEAR}-12-31`;

/** A calendar date as a UTC instant, so formatting never shifts it to another day. */
function instant({ year, month, day }: CivilDate): Date {
  const date = new Date(0);
  date.setUTCFullYear(year, month - 1, day);
  return date;
}

/** A date with the month as a word, so no reader takes 03/04 the wrong way round. */
export function dateText(date: CivilDate, locale: string, weekday = false): string {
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
export function weekdayText(isoWeekday: number, locale: string): string {
  return new Intl.DateTimeFormat(locale, { timeZone: "UTC", weekday: "long" }).format(
    instant(fromEpochDay(3 + isoWeekday)),
  );
}
