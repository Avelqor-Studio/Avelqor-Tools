---
title: "Days From Today Calculator: Add or Subtract Days From a Date"
description: "Days from today calculator: add or subtract days from today or any date, or count weekdays only (Monday to Friday), and see the date and its weekday."
h1: "Days From Today Calculator"
subtitle: "Add or subtract a number of days, or weekdays only, from today or another date to see the date it lands on and its weekday."
primaryKeyword: "days from today"
directAnswer: "To find a date a number of days from today, add the days to today's date, which counts as day 0, so 1 day from today is tomorrow. Subtract them to count back. For example, {{result.main.count}} from {{result.main.start}} is {{result.main.date}}, {{result.main.weeks}} later; {{result.business.count}} (Monday to Friday) from the same date is {{result.business.date}}."
updated: 2026-12-12
example:
  start: "2027-01-15"
  days: 90
  backDays: 30
  shortWeekdays: 10
  months: 3
  monthsStart: "2027-06-15"
workedExample:
  inputs:
    - label: "Start date"
      value: "{{result.main.startDay}}"
    - label: "Days added"
      value: "{{result.main.count}}"
  results:
    - label: "Date"
      value: "{{result.main.date}}"
    - label: "Calendar days"
      value: "{{result.main.days}}"
    - label: "In weeks"
      value: "{{result.main.weeks}}"
    - label: "Weekdays only"
      value: "{{result.business.date}}, {{result.business.days}} later on the calendar"
faq:
  - q: "What date is 90 days from today?"
    a: "It depends on today's date on your device: leave the start date empty and select 90 days. For example, {{result.main.count}} after {{result.main.startDay}} is {{result.main.date}}."
  - q: "Does today count as day 1?"
    a: "No. Today is day 0, so 1 day from today is tomorrow and 7 days from today is the same weekday next week. Counting weekdays only works the same way: the start date is never one of the weekdays counted."
  - q: "How do I add business days to a date?"
    a: "Choose Weekdays only. Saturdays and Sundays are skipped and the start date is not counted, so from a Saturday or Sunday, 1 weekday later is Monday. For example, {{result.short.count}} after {{result.short.startDay}} is {{result.short.date}}, {{result.short.days}} later. Public holidays are not skipped: add one weekday for each holiday that falls on a Monday to Friday in the period. Some rules count business days differently: for some purposes, such as the right to cancel some loans, a US consumer credit rule counts every day except Sundays and federal holidays."
  - q: "How do I find the date a number of days ago?"
    a: "Choose Subtract, then enter the number of days. {{result.back.count}} before {{result.back.startDay}} is {{result.back.date}}. Leave the start date empty to count back from today."
  - q: "Is 90 days the same as 3 months?"
    a: "Not always. Three calendar months are 89 to 92 days long, depending on which months they are: from {{result.monthsA.start}} to {{result.monthsA.end}} is {{result.monthsA.days}}, but from {{result.monthsB.start}} to {{result.monthsB.end}} is {{result.monthsB.days}}. The calculator adds days only, so for a period stated in months, count the months on a calendar."
  - q: "Which date does the calculator use for today?"
    a: "The date on your device, which is never sent anywhere. If your device clock is wrong, enter the start date yourself. For a deadline set in another time zone, enter the date there, which can be a day ahead of yours or behind it."
  - q: "How many weeks is 90 days?"
    a: "Count the full weeks of 7 days and the days left over: {{result.main.days}} is {{result.main.weeks}}. Only whole weeks keep the same weekday; the days left over move it on, so {{result.main.count}} after {{result.main.startDay}} is {{result.main.date}}."
---

This days from today calculator adds days to a date or subtracts them: it counts days from a date you choose, or from today, in calendar days or weekdays only, and shows the date it lands on. {{result.main.count}} from {{result.main.start}} is {{result.main.date}}.

## How to use the calculator

1. Leave the Start date empty to count from today on your device, or enter another date. The Today button empties it again.
2. Choose Add to count forward or Subtract to count back.
3. Enter the Number of days, or select 30 days, 60 days or 90 days.
4. Choose Calendar days, or Weekdays only to skip Saturdays and Sundays.
5. Read the Date with its weekday, the Calendar days from the start date and the same span In weeks. Select Copy link to share your inputs in a link. Reset goes back to 90 days from today.

## How the date is counted

The start date is day 0. Adding 1 day gives the next day, adding 7 days gives the same weekday a week later, and adding 0 days gives the start date itself. Subtracting counts back the same way.

Leap days count like any other day. Every fourth year has a February 29, except century years that cannot be divided evenly by 400: 2000 had one and 1900 did not. A February 29 in the period is one of the days counted.

## Counting weekdays only

With Weekdays only, the calculator counts Mondays to Fridays and skips Saturdays and Sundays. The start date is never counted, so the first weekday counted is the next Monday to Friday after it: from a Saturday, 1 weekday later is Monday. {{result.business.count}} after {{result.business.startDay}} is {{result.business.date}}, {{result.business.days}} later on the calendar.

Each country, and sometimes each region, has its own public holidays, so the calculator skips none of them. The US has its own list of federal holidays; the UK has separate bank holidays for England and Wales, Scotland, and Northern Ireland. For business days, add one weekday for each holiday that falls on a Monday to Friday in the period.

When you add weekdays, the [days between dates calculator](/days-between-dates/) counts them the same way: from the start date to the date found here, it shows the same number of weekdays.

## Counting back: days ago

Choose Subtract to find the date a number of days, or weekdays, before the start date. {{result.back.count}} before {{result.back.startDay}} is {{result.back.date}}. With the start date empty, the result is that many days ago.

## Days, weeks and months

A week is always 7 days, so {{result.main.days}} is {{result.main.weeks}}. Months are not a fixed number of days: three calendar months from {{result.monthsA.start}} end on {{result.monthsA.end}}, {{result.monthsA.days}} later, while three months from {{result.monthsB.start}} end on {{result.monthsB.end}}, {{result.monthsB.days}} later. A period written in days, such as 30, 60 or 90 days, is counted in days here; for a period written in months, count the months on a calendar.

## Deadlines and official time limits

To find a due date, enter the date the period starts from and the number of days it allows. Read the rule first, because it says which days count. US federal civil court rules, for example, do not count the day of the event that starts the period, which matches day 0 here, and they count weekends and legal holidays in between. If the last day is a Saturday, Sunday or legal holiday, the period runs to the next day that is not one. The calculator shows the weekday of the result but never moves it, and it does not know any court's or country's rules: for a legal deadline, check the rule itself or ask a professional.

## The method in steps

1. Take the start date, or today's date on your device if it is empty.
2. Calendar days: add the number of days to the start date, or subtract them.
3. Weekdays only: step one day at a time from the day after the start date, forward or back, and count only Mondays to Fridays until the number is reached. Whole weeks of 5 weekdays move the date by 7 days at once.
4. Show the date with its weekday, and the calendar days between the start date and the date, also as weeks and days left over.

## Limits

- Whole days only: times of day are not used.
- The Gregorian calendar for every date, extended backwards for dates before 1582. Other calendars, such as the Hijri calendar, are not supported.
- Dates from year 1 to 9999. A number of days that would go past them shows an error.
- Weekdays are Monday to Friday. Public holidays are not known, so they count as weekdays.
- When the start date is empty, it uses your device's date. If the device clock is wrong, enter the date yourself.
- Results are not legal advice.

To count the days between two dates you already know, use the [days between dates calculator](/days-between-dates/). To work out an age from a date of birth, use the [age calculator](/age-calculator/). Date and time tools are on the [Date and time calculators](/time/) page, and every tool is in [all tools](/tools/).

## Sources

- [Leap Year](https://www.weather.gov.hk/en/gts/time/basicterms-leapyear.htm) (Hong Kong Observatory; accessed 2026-12-12). Supports: a year that can be divided evenly by 4 is a leap year, except century years that cannot be divided evenly by 400; 2000 was a leap year and 1900 was not; the Gregorian calendar reform of 1582.
- [Federal Rules of Civil Procedure, Rule 6](https://www.law.cornell.edu/rules/frcp/rule_6) (Legal Information Institute, Cornell Law School; accessed 2026-12-12). Supports: a period stated in days excludes the day of the event, counts every day including Saturdays, Sundays and legal holidays, and includes the last day, which runs on to the next day that is not a Saturday, Sunday or legal holiday.
- [Federal Holidays](https://www.opm.gov/policy-data-oversight/pay-leave/federal-holidays/) (US Office of Personnel Management; accessed 2026-12-12). Supports: the list of US federal holidays and their dates.
- [Bank holidays](https://www.gov.uk/bank-holidays) (GOV.UK; accessed 2026-12-12). Supports: separate bank holidays for England and Wales, Scotland, and Northern Ireland.
- [12 CFR 1026.2, Definitions and rules of construction](https://www.consumerfinance.gov/rules-policy/regulations/1026/2/) (Consumer Financial Protection Bureau; accessed 2026-12-12). Supports: for some purposes of the rule, a business day is every calendar day except Sundays and the legal public holidays.

## Your dates stay on your device

Everything runs in your browser. Nothing you type is uploaded. Your inputs go into the page address only when you select Copy link, after a # sign, a part browsers do not send to a server.
