---
title: "Time Card Calculator: Hours Worked, Overtime and Pay"
description: "Add up the hours on your time card: clock-in and clock-out times less unpaid breaks, in hours and minutes or decimal hours, with overtime and gross pay. Free."
h1: "Time Card Calculator"
subtitle: "Turn a week of clock-in and clock-out times into hours worked, overtime hours and gross pay."
primaryKeyword: "time card calculator"
directAnswer: "A time card calculator adds up the time between each clock-in and clock-out, less unpaid breaks. From {{example.start}} to {{example.end}} with a {{example.breakMinutes}}-minute unpaid break, a day is {{result.day}}, or {{result.dayDecimal}} hours. Over {{example.workdays}} such days, the week comes to {{result.total}}, so {{result.overtime}} is overtime past {{example.threshold}} hours a week."
updated: 2026-12-08
example:
  start: "08:00"
  end: "17:00"
  breakMinutes: 30
  workdays: 5
  rate: 20
  threshold: 40
  multiplier: 1.5
  currency: "USD"
  nightStart: "22:00"
  nightEnd: "06:30"
  earlyStart: "08:53"
  lateEnd: "17:07"
workedExample:
  inputs:
    - label: "Monday to Friday"
      value: "{{example.start}} to {{example.end}}"
    - label: "Unpaid break each day"
      value: "{{example.breakMinutes}} minutes"
    - label: "Hourly rate (US dollars)"
      value: "{{example.rate}}"
    - label: "Overtime"
      value: "After {{example.threshold}} hours at {{example.multiplier}} times"
  results:
    - label: "Total hours"
      value: "{{result.total}} ({{result.totalDecimal}})"
    - label: "Regular hours"
      value: "{{result.regular}}"
    - label: "Overtime hours"
      value: "{{result.overtime}} ({{result.overtimeDecimal}})"
    - label: "Regular pay"
      value: "{{result.regularPay}}"
    - label: "Overtime pay"
      value: "{{result.overtimePay}}"
    - label: "Gross pay"
      value: "{{result.totalPay}}"
faq:
  - q: "How do I calculate the hours worked on a time card?"
    a: "For each day, subtract the clock-in time from the clock-out time, then subtract any unpaid break. Add the days together for the week. In the example, {{example.start}} to {{example.end}} less a {{example.breakMinutes}}-minute break is {{result.day}} a day, and {{example.workdays}} days make {{result.total}}."
  - q: "How do I turn hours and minutes into decimal hours?"
    a: "Divide the minutes by 60 and add them to the whole hours. {{result.day}} is {{result.dayDecimal}} hours, and {{result.total}} is {{result.totalDecimal}} hours. Payroll systems often use decimal hours, so the calculator shows both."
  - q: "Do lunch breaks count as hours worked?"
    a: "Under US federal rules, a bona fide meal period, ordinarily 30 minutes or more during which you are completely relieved from duty, is not work time, so enter it as an unpaid break. Short rest breaks of 5 to about 20 minutes count as hours worked, so leave them out of the break."
  - q: "How is overtime worked out on a time card?"
    a: "Add up the hours for the workweek. The hours above the overtime threshold are paid at the overtime rate, which is the hourly rate times the overtime multiplier. In the example, {{result.overtime}} over {{example.threshold}} hours at {{result.overtimeRate}} an hour adds {{result.overtimePay}} to the regular pay of {{result.regularPay}}."
  - q: "Can my employer round my clock-in and clock-out times?"
    a: "US federal rules accept rounding start and stop times to the nearest 5 minutes, or to the nearest tenth or quarter of an hour, if the rounding averages out so that you are paid for all the time you actually work. Choose the same rounding in the calculator to compare its total with your pay stub or payslip."
  - q: "How do I enter a night shift that ends after midnight?"
    a: "Enter the start and end times as they are on the clock. When the end time is earlier than the start time, the calculator counts it as the next day. A shift from {{example.nightStart}} to {{example.nightEnd}} with a {{example.breakMinutes}}-minute break is {{result.night.day}}, entered on the day it starts."
  - q: "Is overtime counted by the day or by the week?"
    a: "US federal law counts overtime by the workweek: hours over 40 in a workweek, a fixed period of seven consecutive 24-hour periods. Some states also count it by the day; California, for example, requires overtime pay for work over eight hours in one workday. This calculator counts overtime by the week only."
---

This time card calculator, also known as a time clock calculator or timesheet calculator, adds up a week of clock-in and clock-out times. In the example, {{example.workdays}} days from {{example.start}} to {{example.end}} with a {{example.breakMinutes}}-minute unpaid break come to {{result.total}}, or {{result.totalDecimal}} decimal hours. With overtime after {{example.threshold}} hours at {{example.multiplier}} times an hourly rate of {{example.rate}}, the gross pay for the week is {{result.totalPay}}.

## How to use the calculator

1. For each day you worked, enter the Start and End times from your time card. Leave both empty on a day off.
2. Enter each day's Unpaid break in minutes, such as a lunch break you clock out for.
3. Optionally, enter your Hourly rate and choose the Currency to see your gross pay.
4. Set Overtime after (hours a week) and the Overtime rate to the rule that applies to you.
5. If your employer rounds clock times, choose the same rule under Round clock times.
6. Read the Results: the Total hours, Regular hours and Overtime hours, with an hourly rate the Regular pay, Overtime pay and Gross pay, and the Hours by day table. Select Copy link to share the time card.

## How it works

For each day, the calculator takes the time from Start to End and subtracts the unpaid break. An End earlier than the Start is counted as the next day, so a night shift from {{example.nightStart}} to {{example.nightEnd}} with a {{example.breakMinutes}}-minute break is {{result.night.day}}. The days are added up for the week.

The hours up to the overtime threshold are regular hours, and every hour above it is an overtime hour. Pay is worked out on the exact minutes: the regular hours at the hourly rate, plus the overtime hours at the overtime rate. Each amount is rounded half up to the currency's smallest unit (a cent, a yen, a fils), and the gross pay is their sum.

The overtime rate shown is rounded to the currency's smallest unit, but the overtime pay uses the exact rate, so it can differ by a few cents from the shown rate times the overtime hours.

Decimal hours are the minutes divided by 60, shown to two decimal places: {{result.day}} is {{result.dayDecimal}} hours. Each day and the total are rounded on their own, so the days' decimal hours can add up to slightly more or less than the total.

## Overtime rules

Under the US Fair Labor Standards Act, covered nonexempt employees must get overtime pay for hours worked over 40 in a workweek, at a rate not less than one and a half times their regular rate of pay. A workweek is a fixed and regularly recurring period of 168 hours: seven consecutive 24-hour periods. The federal law does not require overtime pay for work on Saturdays, Sundays or holidays unless the hours are overtime.

Some states set their own rules. California, for example, requires overtime pay for work over eight hours in one workday as well as over 40 hours in one workweek. Other countries have their own laws, and a contract can pay more than the law requires. Set the threshold and the overtime rate to the rule that applies to you.

If you are paid a salary, or a bonus on top of your hourly rate, the [overtime calculator](/overtime-calculator/) adds that pay to the regular rate and works out the overtime pay from it.

## Rounding clock times

US federal rules accept an employer rounding start and stop times to the nearest 5 minutes, or to the nearest tenth or quarter of an hour, as long as the rounding averages out so that employees are paid for all the time they actually work. With rounding to the nearest quarter hour, {{example.earlyStart}} to {{example.lateEnd}} counts as {{result.rounded.day}} instead of {{result.exact.day}}.

The calculator rounds each start and end time to the nearest step before it works out the day. A time exactly halfway between two steps rounds up.

## Breaks

Short rest breaks of 5 to about 20 minutes count as hours worked under US federal rules, so don't enter them as a break. A bona fide meal period, ordinarily 30 minutes or more during which you are completely relieved from duty, is not work time: enter it as an unpaid break.

## The formulas

With a Start time *S*, an End time *E* and an unpaid break *B* for each day, an overtime threshold *T* in hours, an hourly rate *R* and an overtime multiplier *M*:

- Day hours = *E* − *S* − *B*, with *E* taken on the next day when it is earlier than *S*
- Total hours = the day hours added up for the week
- Regular hours = the smaller of the total hours and *T*
- Overtime hours = total hours − regular hours
- Overtime rate = *R* × *M*
- Gross pay = regular hours × *R* + overtime hours × *R* × *M*, each part rounded half up to the currency's smallest unit
- Decimal hours = minutes ÷ 60, rounded to two decimal places

## Limits

- One workweek of up to seven days, one shift a day. A day with two shifts needs the hours added by hand, as one shift with the gap between them entered as an unpaid break.
- Overtime is counted by the week only. Daily overtime, double time after a number of hours and rules for a seventh day in a row are not modeled.
- The overtime rate is a multiple of the hourly rate you enter. Bonuses, tips, shift premiums and other pay are not included.
- Gross pay is before tax and other deductions. If you are paid in the UK or Australia, the [UK take-home pay calculator](/uk-take-home-pay-calculator/) or the [Australia take-home pay calculator](/au-take-home-pay-calculator/) shows what is left after tax.
- The hourly rate goes up to 1,000,000. The currency list changes only how amounts are written and the smallest unit they round to. It does not convert money.
- Results are for checking your own hours and pay. They are not legal or financial advice.

More calculators for work and pricing are on the [Business calculators](/business/) page, and every tool is in [all tools](/tools/).

## Sources

- [Overtime Pay](https://www.dol.gov/agencies/whd/overtime) (U.S. Department of Labor, Wage and Hour Division; no date on the page; accessed 2026-12-08). Supports: covered nonexempt employees must receive overtime pay for hours worked over 40 in a workweek at a rate not less than time and one-half their regular rates of pay; a workweek is a fixed and regularly recurring period of 168 hours, seven consecutive 24-hour periods; the FLSA does not require overtime pay for work on Saturdays, Sundays or holidays unless overtime is worked on such days.
- [State Minimum Wage Laws](https://www.dol.gov/agencies/whd/minimum-wage/state) (U.S. Department of Labor, Wage and Hour Division; updated 2026-11-05; accessed 2026-12-08). Supports: California requires one and one-half times the regular rate for work in excess of eight hours in one workday and in excess of 40 hours in one workweek.
- [29 CFR § 785.48 Use of time clocks](https://www.law.cornell.edu/cfr/text/29/785.48) (Code of Federal Regulations, Legal Information Institute copy, Cornell Law School; accessed 2026-12-08). Supports: rounding starting and stopping times to the nearest 5 minutes, or to the nearest one-tenth or quarter of an hour, is accepted if it averages out so that employees are fully compensated for all the time they actually work.
- [29 CFR § 785.18 Rest](https://www.law.cornell.edu/cfr/text/29/785.18) (Code of Federal Regulations, Legal Information Institute copy, Cornell Law School; accessed 2026-12-08). Supports: rest periods of short duration, from 5 minutes to about 20 minutes, must be counted as hours worked.
- [29 CFR § 785.19 Meal](https://www.law.cornell.edu/cfr/text/29/785.19) (Code of Federal Regulations, Legal Information Institute copy, Cornell Law School; accessed 2026-12-08). Supports: bona fide meal periods are not worktime; the employee must be completely relieved from duty; ordinarily 30 minutes or more is long enough.
- [Global Financial Data Standards, ISO 4217 currency codes](https://www.six-group.com/en/products-services/financial-information/market-reference-data/data-standards.html) (SIX, maintenance agency for ISO 4217; accessed 2026-12-08). Supports: the currency codes and the minor units amounts are rounded to.

## Your numbers stay on your device

The calculation runs in your browser. Nothing you enter is sent to us. The page address stores your times and settings after a # sign, which browsers never send to a server, so you can copy the link to share the same time card or to come back to it.
