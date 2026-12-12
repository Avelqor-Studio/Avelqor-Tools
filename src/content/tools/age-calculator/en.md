---
title: "Age Calculator: How Old Am I in Years, Months and Days?"
description: "Age calculator: enter your date of birth to see how old you are in years, months and days, in total days and weeks, and how long until your next birthday."
h1: "Age Calculator"
subtitle: "Enter a date of birth to see an exact age in years, months and days, the total in weeks and days, and the next birthday."
primaryKeyword: "age calculator"
directAnswer: "An age calculator tells you how old you are from your date of birth: it counts the whole years, then the months, then the days, up to today or another date. Someone born on {{result.main.birth}} is {{result.main.age}} old on {{result.main.on}}, or {{result.main.totalDays}} in all. Their next birthday, {{result.main.nextDate}}, is {{result.main.nextIn}} days away."
updated: 2026-12-12
example:
  birth: "1990-05-15"
  on: "2026-12-12"
  monthEndBirth: "1990-01-31"
  monthEndOn: "2026-02-28"
  leapBirth: "2000-02-29"
  leapOn: "2027-02-28"
workedExample:
  inputs:
    - label: "Date of birth"
      value: "{{result.main.birth}}"
    - label: "Age on"
      value: "{{result.main.on}}"
  results:
    - label: "Age"
      value: "{{result.main.age}}"
    - label: "In months"
      value: "{{result.main.totalMonths}}"
    - label: "In weeks"
      value: "{{result.main.totalWeeks}}"
    - label: "In days"
      value: "{{result.main.totalDays}}"
    - label: "Next birthday"
      value: "{{result.main.nextDate}}, at age {{result.main.nextAge}}"
    - label: "Weekday of birth"
      value: "{{result.main.born}}"
faq:
  - q: "How do I calculate my exact age in years, months and days?"
    a: "Count the whole years to your last birthday, then the whole months since that birthday, then the days left. Someone born on {{result.main.birth}} is {{result.main.age}} old on {{result.main.on}}. The calculator does the same count for any date of birth and any later date."
  - q: "How old am I if I only know the year I was born?"
    a: "Subtract the birth year from this year, then subtract 1 more if this year's birthday has not come yet. Born in {{result.yearOnly.year}}, you are {{result.yearOnly.after}} on {{result.main.on}} if your birthday has come, or {{result.yearOnly.before}} if it has not. Enter the full date of birth for the exact age."
  - q: "How many days old am I?"
    a: "The calculator shows it under In days, with the same span in weeks and days and in months and days. The day of birth counts as day 0, so you are 1 day old the day after. Someone born on {{result.main.birth}} is {{result.main.totalDays}} old on {{result.main.on}}."
  - q: "How is a birthday on February 29 counted in a common year?"
    a: "The calculator counts it on February 28, the last day of February that year. Born on {{result.leap.birth}}, you turn {{result.leap.years}} on {{result.leap.on}}. If you count it on March 1 instead, each birthday in a common year comes one day later."
  - q: "How are months counted for a birthday on the 29th, 30th or 31st?"
    a: "When a month has no day with the same number as your day of birth, the month is complete on its last day. Born on {{result.monthEnd.birth}}, you are {{result.monthEnd.age}} old on {{result.monthEnd.on}}."
  - q: "Why can my age be different in another time zone?"
    a: "When Age on is empty, the calculator counts to today's date on your device. The date is not the same everywhere at the same moment: a new day, and so a birthday, starts earlier in time zones ahead of yours. For a date that matters in one place, enter that place's date in Age on."
  - q: "What day of the week was I born on?"
    a: "The result shows it under Weekday of birth, worked out on the Gregorian calendar. {{result.main.birth}} was a {{result.main.born}}. For dates before the calendar reform of 1582, the calendar is extended backwards, so the weekday can differ from records of the time."
---

This age calculator answers "how old am I?" from your date of birth: it works out your age in years, months and days, and counts the same span in total months, weeks and days. Someone born on {{result.main.birth}} is {{result.main.age}} old on {{result.main.on}}, and their next birthday is {{result.main.nextDate}}.

## How to use the calculator

1. Enter the Date of birth.
2. Leave Age on empty to count to today's date on your device, or enter another date.
3. Read the Age, the totals, the Next birthday and the Weekday of birth.
4. Select Copy link to share your dates in a link. If Age on is empty, the link counts to the day it is opened. Reset goes back to the example date of birth, counted to today.

## How the age calculator counts years, months and days

The calculator counts whole years first: each birthday adds a year. Then it counts whole months from the last birthday, each month ending on the same day of the month as the date of birth, or on the last day of a shorter month, and then the days left. From {{result.main.birth}} to {{result.main.on}} that is {{result.main.age}}.

The Next birthday is the first birthday after the Age on date, with its weekday, the days until it and the age it brings. On a birthday, the result says so and gives the one after.

## Birthdays on the 29th, 30th or 31st

When a month has no day with the same number as the day of birth, the month ends on its last day. Born on {{result.monthEnd.birth}}, you are {{result.monthEnd.age}} old on {{result.monthEnd.on}}: February has no 31st, so the month is complete on its last day.

A February 29 birthday falls on February 28 in a common year. Born on {{result.leap.birth}}, you turn {{result.leap.years}} on {{result.leap.on}}, and the next birthday is {{result.leap.nextDate}}, at age {{result.leap.nextAge}}. A year is a leap year when it can be divided evenly by 4, except century years, which must divide evenly by 400: 2000 was a leap year and 1900 was not.

## Total months, weeks and days

- In months: the whole months since birth and the days left, {{result.main.totalMonths}} in the example.
- In weeks: the days divided by 7, with the days left, {{result.main.totalWeeks}}.
- In days: every day from the date of birth to the Age on date, {{result.main.totalDays}}. The day of birth itself is day 0.

To count the days between any two dates, not only from a date of birth, use the [days between dates calculator](/days-between-dates/).

## Legal age and official records

A law can set its own rule for when a person reaches an age, for example with a February 29 birthday. The calculator does not follow any country's law. For a legal or official age, ask the authority concerned.

## The method in steps

1. Count the whole months from the date of birth up to and including the Age on date. A month that has no matching day ends on its last day.
2. Years are those months divided by 12; the months left over are the months of the age.
3. The days are counted from the end of the last whole month to the Age on date.
4. Total days count every day between the two dates; weeks are those days divided by 7.

## Limits

- Whole days only: the time of birth is not used.
- The Gregorian calendar for every date, extended backwards for dates before 1582. Other calendars, such as the Hijri calendar, are not supported.
- Dates from year 1 to 9999.
- When Age on is empty, it uses your device's date. If the device clock is wrong, enter the date yourself.
- Results are not legal advice.

To see what money from your birth year is worth today in US dollars, euros or pounds, use the [inflation calculator](/inflation-calculator/). To plan from your age, use the [retirement calculator](/retirement-calculator/). To find the date a number of days before or after today, use the [days from today calculator](/days-from-today/). Date and time tools are on the [Date and time calculators](/time/) page, and every tool is in [all tools](/tools/).

## Sources

- [Leap Year](https://www.weather.gov.hk/en/gts/time/basicterms-leapyear.htm) (Hong Kong Observatory; accessed 2026-12-12). Supports: a year that can be divided evenly by 4 is a leap year, except century years that cannot be divided evenly by 400; 2000 was a leap year and 1900 was not; the Gregorian calendar reform of 1582.

## Your dates stay on your device

Everything runs in your browser. Nothing you type is uploaded. Your dates go into the page address only when you select Copy link, after a # sign, a part browsers do not send to a server.
