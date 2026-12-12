---
title: "Days Between Dates: Date Calculator With Weeks and Weekdays"
description: "Date calculator: count the days between two dates, with or without the start date, in weeks and days, in years, months and days, and the weekdays in between."
h1: "Days Between Dates Calculator"
subtitle: "Count the days from one date to another, with or without the start date, in weeks, in years, months and days, and in weekdays."
primaryKeyword: "days between dates"
directAnswer: "To count the days between two dates, subtract the earlier date from the later one. The earlier date is day 0 and is not counted; the later date is. From {{result.main.start}} to {{result.main.end}} is {{result.main.days}}, or {{result.main.weeks}}, including {{result.main.weekdays}}. Counting both dates adds 1 day: {{result.main.both}}."
updated: 2026-12-12
example:
  start: "2027-01-15"
  end: "2027-09-30"
  monthEndStart: "2027-01-31"
  monthEndEnd: "2027-02-28"
  commonStart: "2027-02-01"
  commonEnd: "2027-03-01"
  leapStart: "2028-02-01"
  leapEnd: "2028-03-01"
workedExample:
  inputs:
    - label: "Start date"
      value: "{{result.main.startDay}}"
    - label: "End date"
      value: "{{result.main.endDay}}"
  results:
    - label: "Days"
      value: "{{result.main.days}}"
    - label: "In weeks"
      value: "{{result.main.weeks}}"
    - label: "In years, months and days"
      value: "{{result.main.span}}"
    - label: "Weekdays"
      value: "{{result.main.weekdays}}"
    - label: "Counting both dates"
      value: "{{result.main.both}}, {{result.main.bothWeekdays}}"
faq:
  - q: "How do I calculate the number of days between two dates?"
    a: "Subtract the earlier date from the later one. The earlier date is day 0, so the count starts the day after it and ends on the later date. From {{result.main.start}} to {{result.main.end}} is {{result.main.days}}."
  - q: "Should I count both the start date and the end date?"
    a: "By default the start date is not counted and the end date is. Count both when every day in the range counts, such as a course that runs from a Monday to a Friday: that adds 1 day, so {{result.main.days}} becomes {{result.main.both}}. Rules for deadlines can set their own count; US federal civil court time limits, for example, leave out the day of the event and include the last day."
  - q: "How many business days are between two dates?"
    a: "The calculator shows the weekdays, Monday to Friday, among the days it counts for the total: {{result.main.weekdays}} in the example. Public holidays are not taken off, because they differ by country and region; subtract the ones that fall on a weekday yourself. Some rules define a business day differently, so check the rule that applies."
  - q: "How many weeks are between two dates?"
    a: "Divide the days by 7: the whole number is the weeks and the remainder is the days left. {{result.main.days}} is {{result.main.weeks}}."
  - q: "Why is a month in the result not always 30 days?"
    a: "A month in the span runs from the start date to the same day number in a later month, so it can be 28, 29, 30 or 31 days long. Where that month is too short, it ends on its last day: from {{result.monthEnd.start}} to {{result.monthEnd.end}} is {{result.monthEnd.span}}, which is {{result.monthEnd.days}}."
  - q: "Does a leap year change the number of days between two dates?"
    a: "Yes, when February 29 falls in the span. From {{result.common.start}} to {{result.common.end}} is {{result.common.days}}, and from {{result.leap.start}} to {{result.leap.end}} is {{result.leap.days}}, because 2028 is a leap year."
  - q: "What happens if the end date is before the start date?"
    a: "The calculator swaps the two dates and says so above the result, so the count is never negative. The days are the same either way. A copied link keeps the dates in the order you entered them."
---

This days between dates calculator, also known as a date calculator or day counter, counts the days from one date to another. From {{result.main.start}} to {{result.main.end}} is {{result.main.days}}, or {{result.main.weeks}}, and {{result.main.weekdays}} fall in those days.

## How to use the calculator

1. Enter the Start date and the End date, or select Today next to either one to use today's date on your device.
2. Tick Count both dates (+1 day) if the start date should count too.
3. Read the Days, the same span In weeks and In years, months and days, and the Weekdays.
4. Select Copy link to share your dates in a link. Reset goes back to the example dates.

## How the days between two dates are counted

The start date is day 0: the count begins the day after it and includes the end date. So from a date to the next day is 1 day, and from a date to itself is 0 days. From {{result.main.startDay}} to {{result.main.endDay}} is {{result.main.days}}.

Leap days count when they fall in the span. Every fourth year has a February 29, except century years that cannot be divided evenly by 400: 2000 had one and 1900 did not. From {{result.common.start}} to {{result.common.end}} is {{result.common.days}}; a year later, from {{result.leap.start}} to {{result.leap.end}}, it is {{result.leap.days}}.

## Counting both dates

Tick Count both dates (+1 day) when the start date counts as well, for example for the days of a course or a trip, where you want every date in the range. It adds the start date to the count: {{result.main.days}} becomes {{result.main.both}}, and {{result.main.weekdays}} becomes {{result.main.bothWeekdays}}. The weekdays go up only when the start date is a Monday to Friday. The years, months and days are then counted to the day after the end date, so a whole calendar month, such as March 1 to March 31, comes out as 1 month.

## Weeks, months and years between dates

- In weeks: the days divided by 7, with the days left, {{result.main.weeks}} in the example.
- In years, months and days: whole months from the start date, each ending on the same day of the month, then the days left, {{result.main.span}}. A month that has no matching day ends on its last day, so from {{result.monthEnd.start}} to {{result.monthEnd.end}} is {{result.monthEnd.span}}.

## Weekdays and business days

The Weekdays figure counts the Mondays to Fridays among the counted days: {{result.main.weekdays}} in the example. It does not take off public holidays, which differ by country and region: the US has its own list of federal holidays, and the UK has separate bank holidays for England and Wales, Scotland, and Northern Ireland. To count business days, subtract the holidays that fall on a weekday.

Not every rule counts business days as Monday to Friday. For some purposes, such as the right to cancel some loans, a US consumer credit rule counts every day except Sundays and federal holidays. Check the rule that applies to you.

## Deadlines and official time limits

Rules for deadlines can say which days count. US federal civil court rules, for example, leave out the day of the event that starts the period, count every day including weekends and holidays, and include the last day; if it is a Saturday, Sunday or legal holiday, the period runs to the next day that is not one. The calculator does not follow any court's or country's rules; for a legal deadline, check the rule itself or ask a professional.

## The method in steps

1. If the end date is before the start date, swap them.
2. Days are the end date minus the start date; if both dates count, add 1.
3. Weeks are those days divided by 7; the remainder is the days left.
4. Years, months and days: count the whole months from the start date to the end date, or to the day after it if both dates count. A month that has no matching day ends on its last day. Years are those months divided by 12, and the days are counted from the end of the last whole month.
5. Weekdays are the Mondays to Fridays from the day after the start date to the end date, and the start date too if both dates count.

## Limits

- Whole days only: times of day are not used.
- The Gregorian calendar for every date, extended backwards for dates before 1582. Other calendars, such as the Hijri calendar, are not supported.
- Dates from year 1 to 9999.
- Public holidays are not known, so weekdays include them.
- Results are not legal advice.

For an exact age from a date of birth, with the next birthday, use the [age calculator](/age-calculator/). To find the date a number of days before or after a date, use the [days from today calculator](/days-from-today/). Date and time tools are on the [Date and time calculators](/time/) page, and every tool is in [all tools](/tools/).

## Sources

- [Leap Year](https://www.weather.gov.hk/en/gts/time/basicterms-leapyear.htm) (Hong Kong Observatory; accessed 2026-12-12). Supports: a year that can be divided evenly by 4 is a leap year, except century years that cannot be divided evenly by 400; 2000 was a leap year and 1900 was not; the Gregorian calendar reform of 1582.
- [Federal Rules of Civil Procedure, Rule 6](https://www.law.cornell.edu/rules/frcp/rule_6) (Legal Information Institute, Cornell Law School; accessed 2026-12-12). Supports: a period stated in days excludes the day of the event, counts every day including Saturdays, Sundays and legal holidays, and includes the last day, which runs on to the next day that is not a Saturday, Sunday or legal holiday.
- [Federal Holidays](https://www.opm.gov/policy-data-oversight/pay-leave/federal-holidays/) (US Office of Personnel Management; accessed 2026-12-12). Supports: the list of US federal holidays and their dates.
- [Bank holidays](https://www.gov.uk/bank-holidays) (GOV.UK; accessed 2026-12-12). Supports: separate bank holidays for England and Wales, Scotland, and Northern Ireland.
- [12 CFR 1026.2, Definitions and rules of construction](https://www.consumerfinance.gov/rules-policy/regulations/1026/2/) (Consumer Financial Protection Bureau; accessed 2026-12-12). Supports: for some purposes of the rule, a business day is every calendar day except Sundays and the legal public holidays.

## Your dates stay on your device

Everything runs in your browser. Nothing you type is uploaded. Your dates go into the page address only when you select Copy link, after a # sign, a part browsers do not send to a server.
