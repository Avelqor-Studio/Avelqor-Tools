// Calendar dates as whole days in the proleptic Gregorian calendar: no clock time and no time
// zone, so a span never gains or loses an hour at a daylight-saving change. Days are counted
// from 1970-01-01 with Howard Hinnant's days_from_civil and civil_from_days algorithms
// (https://howardhinnant.github.io/date_algorithms.html), exact for every year in range.

/** A calendar date; `month` is 1–12. */
export interface CivilDate {
  readonly year: number;
  readonly month: number;
  readonly day: number;
}

/** A span in whole years, months and days. */
export interface DateSpan {
  readonly years: number;
  readonly months: number;
  readonly days: number;
}

/** The years a date field accepts: four digits, as `<input type="date">` writes them. */
export const MIN_YEAR = 1;
export const MAX_YEAR = 9999;

const MONTH_DAYS = [31, 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31] as const;

export const isLeapYear = (year: number): boolean =>
  (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0;

export function daysInMonth(year: number, month: number): number {
  return month === 2 && isLeapYear(year) ? 29 : (MONTH_DAYS[month - 1] ?? 0);
}

/** `YYYY-MM-DD` as a date, or null when it is not a real date within the years accepted. */
export function parseIsoDate(text: string): CivilDate | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(text.trim());
  if (!match) return null;
  const [year, month, day] = [Number(match[1]), Number(match[2]), Number(match[3])];
  if (year < MIN_YEAR || year > MAX_YEAR || month < 1 || month > 12) return null;
  if (day < 1 || day > daysInMonth(year, month)) return null;
  return { year, month, day };
}

export function formatIsoDate({ year, month, day }: CivilDate): string {
  const pad = (value: number, size: number) => String(value).padStart(size, "0");
  return `${pad(year, 4)}-${pad(month, 2)}-${pad(day, 2)}`;
}

/** Days since 1970-01-01 (negative before it). */
export function toEpochDay({ year, month, day }: CivilDate): number {
  const y = month <= 2 ? year - 1 : year;
  const era = Math.floor(y / 400);
  const yearOfEra = y - era * 400;
  const shifted = (month + 9) % 12; // March is 0, so the leap day ends the year
  const dayOfYear = Math.floor((153 * shifted + 2) / 5) + day - 1;
  const dayOfEra =
    yearOfEra * 365 + Math.floor(yearOfEra / 4) - Math.floor(yearOfEra / 100) + dayOfYear;
  return era * 146097 + dayOfEra - 719468;
}

export function fromEpochDay(epochDay: number): CivilDate {
  const z = epochDay + 719468;
  const era = Math.floor(z / 146097);
  const dayOfEra = z - era * 146097;
  const yearOfEra = Math.floor(
    (dayOfEra -
      Math.floor(dayOfEra / 1460) +
      Math.floor(dayOfEra / 36524) -
      Math.floor(dayOfEra / 146096)) /
      365,
  );
  const dayOfYear =
    dayOfEra - (365 * yearOfEra + Math.floor(yearOfEra / 4) - Math.floor(yearOfEra / 100));
  const shifted = Math.floor((5 * dayOfYear + 2) / 153);
  const day = dayOfYear - Math.floor((153 * shifted + 2) / 5) + 1;
  const month = shifted < 10 ? shifted + 3 : shifted - 9;
  return { year: yearOfEra + era * 400 + (month <= 2 ? 1 : 0), month, day };
}

/** ISO weekday: 1 is Monday, 7 is Sunday. 1970-01-01 was a Thursday. */
export function isoWeekday(date: CivilDate): number {
  return ((((toEpochDay(date) + 3) % 7) + 7) % 7) + 1;
}

/** Negative when `a` is earlier, 0 on the same day, positive when later. */
export const compareDates = (a: CivilDate, b: CivilDate): number => toEpochDay(a) - toEpochDay(b);

export const daysBetween = (start: CivilDate, end: CivilDate): number =>
  toEpochDay(end) - toEpochDay(start);

export const addDays = (date: CivilDate, days: number): CivilDate =>
  fromEpochDay(toEpochDay(date) + days);

/** Adds whole months; a day past the end of the new month becomes its last day. */
export function addMonths(date: CivilDate, months: number): CivilDate {
  const index = date.year * 12 + (date.month - 1) + months;
  const year = Math.floor(index / 12);
  const month = index - year * 12 + 1;
  return { year, month, day: Math.min(date.day, daysInMonth(year, month)) };
}

/**
 * The span from `start` to `end` (not earlier) by anniversaries: the most whole months that
 * fit, each month on the same day number or on the last day of a shorter month, then the days
 * left. So 31 January to 28 February is one month, and a 29 February birthday falls on
 * 28 February in a common year.
 */
export function spanBetween(start: CivilDate, end: CivilDate): DateSpan {
  if (compareDates(end, start) < 0) throw new RangeError("end is before start");
  let months = (end.year - start.year) * 12 + (end.month - start.month);
  if (compareDates(addMonths(start, months), end) > 0) months -= 1;
  const days = daysBetween(addMonths(start, months), end);
  return { years: Math.floor(months / 12), months: months % 12, days };
}

/**
 * The weekdays (Monday to Friday) among the days `daysBetween` counts: the start date is day 0
 * and is not counted, every later day up to and including `end` is. `end` must not be earlier.
 * Public holidays are not known here.
 */
export function weekdaysBetween(start: CivilDate, end: CivilDate): number {
  const days = daysBetween(start, end);
  if (days < 0) throw new RangeError("end is before start");
  let count = Math.floor(days / 7) * 5;
  // The days past the whole weeks, from the day after start.
  let weekday = isoWeekday(start);
  for (let i = 0; i < days % 7; i++) {
    weekday = (weekday % 7) + 1;
    if (weekday <= 5) count += 1;
  }
  return count;
}

/**
 * The date `count` weekdays (Monday to Friday) after `date`, or before it when `direction` is -1.
 * The start date is never counted, so from a Saturday, 1 weekday later is the Monday. Public
 * holidays are not known here.
 */
export function addWeekdays(date: CivilDate, count: number, direction: 1 | -1 = 1): CivilDate {
  if (count <= 0) return date;
  // Whole weeks of 5 weekdays first; the last 1 to 5 are stepped day by day, so the result is
  // always a weekday, even from a weekend.
  const weeks = Math.floor((count - 1) / 5);
  let rest = count - weeks * 5;
  let day = toEpochDay(date) + direction * weeks * 7;
  while (rest > 0) {
    day += direction;
    if (isoWeekday(fromEpochDay(day)) <= 5) rest -= 1;
  }
  return fromEpochDay(day);
}
