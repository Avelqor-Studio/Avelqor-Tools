// An age from a date of birth to a later date: the span by anniversaries, the same span as
// totals, the next birthday and the weekday of birth. Whole days only (see date.ts).
import {
  addMonths,
  type CivilDate,
  compareDates,
  type DateSpan,
  daysBetween,
  isoWeekday,
  spanBetween,
} from "./date";

interface NextBirthday {
  readonly date: CivilDate;
  /** ISO weekday, 1 Monday to 7 Sunday. */
  readonly weekday: number;
  readonly daysUntil: number;
  /** The age the birthday brings. */
  readonly age: number;
}

export interface Age {
  readonly span: DateSpan;
  /** The span as whole months and the days left. */
  readonly totalMonths: number;
  readonly totalDays: number;
  /** The span as whole weeks and the days left. */
  readonly totalWeeks: number;
  readonly weekDays: number;
  /** The date is a birthday (an anniversary after the day of birth). */
  readonly birthday: boolean;
  readonly next: NextBirthday;
  readonly birthWeekday: number;
}

/** The birthday in year `age` after the birth year: 29 February falls on 28 February. */
const anniversary = (birth: CivilDate, age: number): CivilDate => addMonths(birth, age * 12);

/** The age on `on`, which must not be before `birth`. */
export function ageOn(birth: CivilDate, on: CivilDate): Age {
  if (compareDates(on, birth) < 0) throw new RangeError("the date is before the birth date");
  const span = spanBetween(birth, on);
  const totalDays = daysBetween(birth, on);
  // The anniversary after `on`: the span holds the most whole months, so the next whole year
  // lies after it, even on a birthday.
  const nextDate = anniversary(birth, span.years + 1);
  return {
    span,
    totalMonths: span.years * 12 + span.months,
    totalDays,
    totalWeeks: Math.floor(totalDays / 7),
    weekDays: totalDays % 7,
    birthday: span.years > 0 && span.months === 0 && span.days === 0,
    next: {
      date: nextDate,
      weekday: isoWeekday(nextDate),
      daysUntil: daysBetween(on, nextDate),
      age: span.years + 1,
    },
    birthWeekday: isoWeekday(birth),
  };
}
