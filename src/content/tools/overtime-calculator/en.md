---
title: "Overtime Calculator: Time and a Half and Overtime Pay"
description: "Overtime calculator for one workweek: overtime pay at time and a half or any multiple of your regular rate, a salary or bonus included, and the total. Free."
h1: "Overtime Calculator"
subtitle: "Work out a week's overtime pay from your hours and your pay: the regular rate, the overtime premium and the total."
primaryKeyword: "overtime calculator"
directAnswer: "An overtime calculator pays each hour over the threshold at your regular rate times the overtime multiplier, 1.5 for time and a half. At {{example.rate}} an hour for {{example.hours}} hours, with overtime after {{example.threshold}} hours at {{example.multiplier}} times, the overtime rate is {{result.overtimeRate}} and the week's pay is {{result.total}}."
updated: 2026-12-08
example:
  rate: 20
  hours: 45
  threshold: 40
  multiplier: 1.5
  currency: "USD"
  salary: 405
  salaryHours: 45
  bonusRate: 15
  bonusHours: 50
  bonus: 100
workedExample:
  inputs:
    - label: "Hourly rate (US dollars)"
      value: "{{example.rate}}"
    - label: "Hours worked this week"
      value: "{{example.hours}}"
    - label: "Overtime"
      value: "After {{example.threshold}} hours at {{example.multiplier}} times"
  results:
    - label: "Straight-time pay"
      value: "{{result.straightTime}}"
    - label: "Overtime rate"
      value: "{{result.overtimeRate}}"
    - label: "Overtime premium"
      value: "{{result.premium}}"
    - label: "Total pay"
      value: "{{result.total}}"
faq:
  - q: "How do I calculate time and a half?"
    a: "Multiply your regular rate by 1.5. At {{example.rate}} an hour, time and a half is {{result.overtimeRate}} an hour. The extra half rate on {{result.overtimeHours}} overtime hours adds {{result.premium}} to the straight-time pay of {{result.straightTime}}, so the week comes to {{result.total}}."
  - q: "What is the regular rate of pay?"
    a: "Under US federal law, it is all the pay for the workweek, apart from the payments the law excludes, divided by the hours worked. It can be higher than your hourly rate: {{example.bonusHours}} hours at {{example.bonusRate}} plus a {{example.bonus}} bonus is a regular rate of {{result.bonus.regularRate}}."
  - q: "How is overtime worked out on a salary?"
    a: "If a fixed weekly salary pays for all the hours you work, divide it by the hours to get the regular rate, then add half that rate for each overtime hour. The US Department of Labor's example: {{example.salary}} for {{example.salaryHours}} hours is {{result.salary.regularRate}} an hour, and {{result.salary.overtimeHours}} overtime hours add {{result.salary.premium}}."
  - q: "Does a bonus change my overtime pay?"
    a: "Under US federal law, a bonus promised in advance, for example for hitting a target, counts toward the regular rate, so it raises the overtime rate too. A bonus that is entirely at the employer's discretion and not promised in advance is left out. Enter the bonus under Other pay this week to see the difference."
  - q: "Can overtime be averaged over two weeks?"
    a: "Generally not under US federal law. Each workweek stands alone: the overtime in a long week is still owed when a short week follows, even if the two weeks average 40 hours or less."
  - q: "Do I get overtime for working on a weekend or a holiday?"
    a: "US federal law does not require extra pay just because the work is on a Saturday, Sunday, holiday or regular day of rest. Those hours count toward the 40 in the workweek like any others, so hours over 40 get overtime whatever the day. An employer or a contract can pay more."
  - q: "How do I work out double time?"
    a: "Set Overtime rate to 2. Each hour over the threshold then pays twice the regular rate. Whether double time applies depends on your employer, your contract or where you work."
---

This overtime calculator, also known as an overtime pay calculator or time and a half calculator, works out one workweek's pay the way the US Department of Labor describes it. In the example, {{example.hours}} hours at {{example.rate}} an hour, with overtime after {{example.threshold}} hours at {{example.multiplier}} times, come to {{result.total}}: {{result.straightTime}} at the straight-time rate plus an overtime premium of {{result.premium}}.

## How to use the calculator

1. Enter your Hourly rate, or your Weekly salary if you are paid one. If you are paid both, enter both.
2. Optionally, enter Other pay this week that counts toward the regular rate, such as a bonus promised for hitting a target.
3. Enter the Hours worked this week, in decimal hours.
4. Set Overtime after (hours a week) and the Overtime rate to the rule that applies to you, and choose the Currency.
5. Read the Results: the Total pay, the Straight-time pay and the Overtime premium, the Regular rate, the Overtime rate and the Overtime hours. Select Copy link to share them.

## How overtime pay is calculated

Under the US Fair Labor Standards Act, covered employees who are not exempt must get overtime pay for hours worked over 40 in a workweek, at a rate not less than one and a half times their regular rate of pay. Each workweek stands on its own: hours can't be averaged over two or more weeks. The law does not require extra pay just because the work is on a Saturday, Sunday, holiday or regular day of rest.

The calculator first adds up the straight-time pay for the week: the hourly rate for every hour worked, plus the salary and any other pay. Dividing it by the hours worked gives the regular rate. Each hour over the threshold then adds a premium of the regular rate times the overtime multiplier minus 1: half the regular rate at time and a half. The total pay is the straight-time pay plus the premium.

## Time and a half

Time and a half means an overtime rate of 1.5 times the regular rate. At {{example.rate}} an hour, it is {{result.overtimeRate}} an hour. Paying {{result.regularHours}} hours at {{example.rate}} and {{result.overtimeHours}} hours at {{result.overtimeRate}} gives the same {{result.total}} as the straight-time pay plus the premium.

The overtime rate shown is rounded to the currency's smallest unit, but the premium uses the exact regular rate, so the shown overtime rate times the overtime hours can differ from the result by a few cents.

## The regular rate

The regular rate includes all pay for employment, apart from certain payments the law itself excludes. A bonus is left out only if it is at the employer's discretion and not paid under any prior contract, agreement or promise, so a bonus promised for hitting a target counts. With {{example.bonusHours}} hours at {{example.bonusRate}} and a {{example.bonus}} bonus, the straight-time pay is {{result.bonus.straightTime}}, the regular rate is {{result.bonus.regularRate}} instead of {{example.bonusRate}}, and the overtime rate is {{result.bonus.overtimeRate}}.

A fixed salary for a workweek longer than 40 hours pays the straight time for every hour, but not the overtime premium. The US Department of Labor's example is a weekly salary of {{example.salary}} for a {{example.salaryHours}}-hour workweek: the regular rate is {{result.salary.regularRate}}, and the {{result.salary.overtimeHours}} overtime hours each add half that rate, {{result.salary.premium}} on top of the salary.

## Overtime in states and other countries

Some states set their own rules. California, for example, requires overtime pay for work over eight hours in one workday as well as over 40 hours in one workweek. Other countries have their own laws, and a contract can pay more than the law requires. Set the threshold and the overtime rate to the rule that applies to you. To add up the hours from clock-in and clock-out times first, use the [time card calculator](/time-card-calculator/).

## The formulas

With an hourly rate *R*, a weekly salary *S*, other pay *B*, hours worked *H*, an overtime threshold *T* and an overtime multiplier *M*:

- Straight-time pay *P* = *R* × *H* (rounded half up to the currency's smallest unit) + *S* + *B*
- Regular rate = *P* ÷ *H*
- Overtime hours *O* = *H* − *T*, or 0 when *H* is not above *T*
- Overtime rate = *M* × regular rate
- Overtime premium = (*M* − 1) × regular rate × *O*, rounded half up to the currency's smallest unit
- Total pay = *P* + overtime premium

## Limits

- One workweek. Overtime is counted by the week only: daily overtime and rules for a seventh day in a row are not modeled.
- One overtime rate. Double time after a number of hours, on top of time and a half, is not modeled.
- It does not decide whether you are exempt from overtime or whether a payment counts toward the regular rate: enter only the pay that does.
- Total pay is before tax and other deductions. If you are paid in the UK or Australia, the [UK take-home pay calculator](/uk-take-home-pay-calculator/) or the [Australia take-home pay calculator](/au-take-home-pay-calculator/) shows what is left after tax.
- Amounts go up to 1,000,000 an hour and 100,000,000 a week. The currency list changes only how amounts are written and the smallest unit they round to. It does not convert money.
- Results are for checking your own pay. They are not legal or financial advice.

More calculators for work and pricing are on the [Business calculators](/business/) page, and every tool is in [all tools](/tools/).

## Sources

- [Fact Sheet #23: Overtime Pay Requirements of the FLSA](https://www.dol.gov/agencies/whd/fact-sheets/23-flsa-overtime-pay) (U.S. Department of Labor, Wage and Hour Division; revised October 2019; accessed 2026-12-08). Supports: overtime pay for hours worked in excess of 40 in a workweek at not less than time and one-half the regular rate; the regular rate includes all remuneration for employment except certain payments excluded by the Act; averaging of hours over two or more weeks is not permitted; no overtime pay required for work on Saturdays, Sundays, holidays or regular days of rest, as such; a fixed salary for a workweek longer than 40 hours does not discharge the overtime obligation, with the $405 salary for 45 hours, a $9.00 regular rate and $4.50 × 5 = $22.50 example.
- [Fact Sheet #56A: Overview of the Regular Rate of Pay Under the FLSA](https://www.dol.gov/agencies/whd/fact-sheets/56a-regular-rate) (U.S. Department of Labor, Wage and Hour Division; December 2019; accessed 2026-12-08). Supports: the regular rate is the total compensation in the workweek, except statutory exclusions, divided by the total hours worked; a discretionary bonus is excluded only if it is not paid under any prior contract, agreement or promise.
- [Overtime Pay](https://www.dol.gov/agencies/whd/overtime) (U.S. Department of Labor, Wage and Hour Division; no date on the page; accessed 2026-12-08). Supports: covered employees who are not exempt must receive overtime pay for hours worked over 40 in a workweek at a rate not less than time and one-half their regular rates of pay.
- [State Minimum Wage Laws](https://www.dol.gov/agencies/whd/minimum-wage/state) (U.S. Department of Labor, Wage and Hour Division; updated 2026-11-05; accessed 2026-12-08). Supports: California requires one and one-half times the regular rate for work in excess of eight hours in one workday and in excess of 40 hours in one workweek.
- [Global Financial Data Standards, ISO 4217 currency codes](https://www.six-group.com/en/products-services/financial-information/market-reference-data/data-standards.html) (SIX, maintenance agency for ISO 4217; accessed 2026-12-08). Supports: the currency codes and the minor units amounts are rounded to.

## Your numbers stay on your device

The calculation runs in your browser. Nothing you enter is sent to us. The page address stores your inputs after a # sign, which browsers never send to a server, so you can copy the link to share the same calculation or to come back to it.
