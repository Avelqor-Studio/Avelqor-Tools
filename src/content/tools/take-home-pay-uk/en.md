---
title: "UK Take-Home Pay Calculator: Salary After Tax and NI"
description: "Free UK take home pay calculator: see your salary after Income Tax, National Insurance, student loan and pension by year, month and week. Includes Scotland."
h1: "UK Take-Home Pay Calculator"
subtitle: "Enter your gross pay to see what you take home after Income Tax, National Insurance, student loan and pension, per year, month and week."
primaryKeyword: "take home pay calculator"
directAnswer: "This UK take home pay calculator works out your pay after Income Tax and National Insurance for the {{result.taxYear.label}} tax year. On {{example.pay}} a year in England or Northern Ireland, you pay {{result.year.incomeTax}} of Income Tax and {{result.year.nationalInsurance}} of National Insurance, so you take home {{result.year.takeHome}} a year, or {{result.month.takeHome}} a month."
updated: 2026-12-07
example:
  pay: 40000
  per: "year"
  region: "england-ni"
  studentLoan: "none"
  postgraduateLoan: false
  pensionPercent: 0
  pensionMethod: "net-pay"
  currency: "GBP"
workedExample:
  inputs:
    - label: "Gross pay a year"
      value: "{{example.pay}}"
    - label: "Where you live"
      value: "{{result.region}}"
    - label: "Tax year"
      value: "{{result.taxYear.label}}"
    - label: "Student loan"
      value: "{{result.studentLoan}}"
    - label: "Pension contribution"
      value: "{{example.pensionPercent}}"
  results:
    - label: "Personal Allowance"
      value: "{{result.allowance}}"
    - label: "Income Tax is charged on"
      value: "{{result.taxable}}"
    - label: "Income Tax a year"
      value: "{{result.year.incomeTax}}"
    - label: "National Insurance a year"
      value: "{{result.year.nationalInsurance}}"
    - label: "Take-home pay a year"
      value: "{{result.year.takeHome}}"
    - label: "Take-home pay a month"
      value: "{{result.month.takeHome}}"
    - label: "Take-home pay a week"
      value: "{{result.week.takeHome}}"
faq:
  - q: "How much is {{example.pay}} a year after tax in the UK?"
    a: "In England or Northern Ireland, in the {{result.taxYear.label}} tax year, {{example.pay}} a year leaves {{result.year.takeHome}} after {{result.year.incomeTax}} of Income Tax and {{result.year.nationalInsurance}} of National Insurance: {{result.month.takeHome}} a month or {{result.week.takeHome}} a week. That is with the standard Personal Allowance, no student loan and no pension contribution. In Scotland, the same pay leaves {{result.scotland.takeHome}} a year."
  - q: "Is Income Tax different in Scotland?"
    a: "Yes. If you live in Scotland, Income Tax has six bands from {{result.scottish.starter.rate}} to {{result.scottish.top.rate}} instead of three, while the Personal Allowance and National Insurance are the same as in the rest of the UK. Whether you pay more or less depends on your pay. On {{example.pay}} a year, Income Tax in Scotland is {{result.scotland.tax}} instead of {{result.year.incomeTax}}, so you take home {{result.scotland.less}} less. Choose Scotland under Where you live. Wales has its own Income Tax rates, but for the {{result.taxYear.label}} tax year they match England and Northern Ireland."
  - q: "Does a workplace pension reduce my Income Tax?"
    a: "Yes, a workplace pension gets tax relief, but how it shows up depends on how it is taken. With a net pay arrangement, your employer takes the contribution out of your pay before Income Tax: {{result.pension.percent}} of {{example.pay}} is {{result.pension.contribution}}, and your Income Tax falls from {{result.year.incomeTax}} to {{result.pension.netPayTax}}. National Insurance is still worked out on your whole pay. With relief at source, {{result.pension.fromPay}} comes out of your pay after tax, so the Income Tax taken from your pay through PAYE does not go down: it stays at {{result.year.incomeTax}}. Instead, your pension scheme claims {{result.pension.relief}} of tax relief at {{result.pension.reliefRate}} and adds it to your pension. Either way, {{result.pension.contribution}} goes into your pension and your take-home pay falls by {{result.pension.cost}}."
  - q: "How much student loan will I repay from my salary?"
    a: "You repay a percentage of your income above your plan's yearly threshold: {{result.loans.planOne.rate}} above {{result.loans.planOne.threshold}} on Plan 1, above {{result.loans.planTwo.threshold}} on Plan 2, above {{result.loans.planFour.threshold}} on Plan 4 and above {{result.loans.planFive.threshold}} on Plan 5. A Postgraduate Loan is {{result.loans.postgraduate.rate}} above {{result.loans.postgraduate.threshold}}, on top of any undergraduate plan. Repayments are worked out on your pay before tax and before a pension contribution, and rounded down to whole pounds. If you earn at or below the threshold, you repay nothing."
  - q: "What happens to my Personal Allowance if I earn over {{result.taper.above}}?"
    a: "It goes down by {{result.taper.lose}} for every {{result.taper.per}} of income above {{result.taper.above}}, so it is zero from {{result.taper.zeroAt}}. Between those two figures, each extra pound loses part of the allowance as well as being taxed at the higher rate. A net pay pension contribution lowers the income the taper uses, and the calculator includes that. Relief at source contributions lower it too, by the contribution with its basic-rate relief added, but the calculator does not include that."
  - q: "Why is my payslip different from the calculator?"
    a: "The calculator works on a whole year at a steady pay with the standard Personal Allowance, then divides the yearly figures by 12 and 52. It does not use tax codes or salary sacrifice. Your employer works out tax and National Insurance on each payday from your tax code and that period's pay, so a payslip can differ slightly. It can differ more if your tax code is not the standard one, your pay changed during the year, you are paid a bonus, you have benefits such as a company car, or you pay into a pension through salary sacrifice. Your payslip shows your tax code and your National Insurance letter."
  - q: "How much National Insurance does an employee pay?"
    a: "Employees pay Class 1 National Insurance on their earnings. You pay nothing on pay up to {{result.niFrom}} a year, {{result.niMain}} on pay between {{result.niFrom}} and {{result.niUpTo}}, and {{result.niUpper}} on pay above {{result.niUpTo}}. These are the Class 1 rates GOV.UK gives for most people, and the rates for National Insurance category letter A, the only letter the calculator uses. National Insurance is worked out on your pay before a net pay pension contribution is taken off, so that contribution lowers your Income Tax but not your National Insurance. On {{example.pay}} a year, you pay {{result.year.nationalInsurance}}."
---

A take home pay calculator, also called a UK salary calculator or tax calculator, turns your gross pay into what reaches your bank account. On {{example.pay}} a year in England or Northern Ireland in the {{result.taxYear.label}} tax year, Income Tax takes {{result.year.incomeTax}} and National Insurance {{result.year.nationalInsurance}}, so you take home {{result.year.takeHome}}: {{result.month.takeHome}} a month or {{result.week.takeHome}} a week. The calculator uses the rates for the {{result.taxYear.label}} tax year only, from {{result.taxYear.from}} to {{result.taxYear.to}}.

## How to use the calculator

1. Enter your gross pay: your salary or wages before tax and any other deductions. Choose whether it is a yearly, monthly or weekly amount.
2. Choose where you live: England or Northern Ireland, Scotland or Wales.
3. If you repay a student loan, choose your plan, and tick the box if you also repay a Postgraduate Loan.
4. If you pay into a pension, enter your contribution as a percentage of your gross pay and choose how it is taken.
5. Read your take-home pay a year, a month and a week, and the breakdown of each deduction. Under it, the page shows the tax year and the official pages the rates come from, with the date each was checked. Select Copy link to keep the calculation.

## How it works

The calculator starts from your gross pay for the year. A monthly figure is multiplied by 12 and a weekly figure by 52.

**Income Tax.** The first {{result.allowance}} of the year is your Personal Allowance, which is not taxed. It goes down by {{result.taper.lose}} for every {{result.taper.per}} of income above {{result.taper.above}} and is zero from {{result.taper.zeroAt}}. In England, Northern Ireland and Wales, the rest is taxed at {{result.england.basic.rate}} up to {{result.england.basic.upTo}}, {{result.england.higher.rate}} up to {{result.england.higher.upTo}} and {{result.england.additional.rate}} above. In Scotland, the rates are {{result.scottish.starter.rate}} up to {{result.scottish.starter.upTo}}, {{result.scottish.basic.rate}} up to {{result.scottish.basic.upTo}}, {{result.scottish.intermediate.rate}} up to {{result.scottish.intermediate.upTo}}, {{result.scottish.higher.rate}} up to {{result.scottish.higher.upTo}}, {{result.scottish.advanced.rate}} up to {{result.scottish.advanced.upTo}} and {{result.scottish.top.rate}} above. These limits include the standard Personal Allowance.

**National Insurance.** Employees pay {{result.niMain}} on pay between {{result.niFrom}} and {{result.niUpTo}} a year, and {{result.niUpper}} on pay above it. On {{example.pay}}, that is {{result.niMain}} of {{result.niOnPay}}: {{result.year.nationalInsurance}}.

**Student loans.** Each plan takes a percentage of your pay above its threshold, worked out on your pay before tax and rounded down to whole pounds.

**Pension.** With a net pay arrangement, your contribution comes off your pay before Income Tax, so you pay less tax; National Insurance and student loan repayments are still worked out on your whole pay. With relief at source, your contribution comes out of your pay after tax, and your pension scheme adds tax relief at {{result.pension.reliefRate}}. Your take-home pay only shows what leaves your pay. To see what your contributions could add up to by the time you stop working, try the [retirement calculator](/retirement-calculator/).

**Rounding.** Amounts are worked out exactly in pence. Income Tax and National Insurance are rounded to the nearest penny, with an exact half penny rounded down, as HMRC's guide for employers does for National Insurance. Student loan repayments are rounded down to whole pounds. Each monthly and weekly figure is the yearly figure divided by 12 or 52 and rounded the same way, and the take-home pay is the gross pay minus the deductions, so every column adds up exactly.

## Limits

- The rates are for the {{result.taxYear.label}} tax year only, from {{result.taxYear.from}} to {{result.taxYear.to}}. Rates and thresholds can change every April. To compare a pay rise with how much prices have risen, try the [inflation calculator](/inflation-calculator/).
- It is for employees paid through PAYE. It does not cover self-employed people or company directors, and it does not include benefits in kind, bonuses, other income or anything you pay through Self Assessment. For pay in Australia, use the [Australia take-home pay calculator](/au-take-home-pay-calculator/).
- It uses the standard Personal Allowance. It does not read tax codes and does not include Marriage Allowance, Blind Person's Allowance or other allowances.
- National Insurance uses the rates for category letter A only. Other category letters, which your payslip shows, are not modelled.
- Pension contributions are a percentage of your whole gross pay. Salary sacrifice is not modelled. With relief at source, if you pay Income Tax above {{result.pension.reliefRate}}, your pension provider claims only the first {{result.pension.reliefRate}} for you; any further relief is not in the figures, and nor is the effect of the contribution on the Personal Allowance taper.
- If you have more than one undergraduate student loan plan, choose the one with the lowest threshold.
- Monthly and weekly figures are the year divided by 12 and 52. Your payslip is worked out each payday, so it can differ slightly.
- Pay goes up to {{result.maxPay}} a year, month or week.
- Estimates for the {{result.taxYear.label}} tax year, for planning. They are not financial or tax advice. A payslip can differ.

For what your pay can do next, try the [savings goal calculator](/savings-goal-calculator/) or the [mortgage calculator](/mortgage-calculator/). More calculators are on the [Finance calculators](/finance/) page, and every tool is in [all tools](/tools/).

## Sources

Rates and rules for the {{result.taxYear.label}} tax year, each as read on the date given:

- [{{result.sources.employerRates.title}}](https://www.gov.uk/guidance/rates-and-thresholds-for-employers-2026-to-2027) ({{result.sources.employerRates.authority}}; checked {{result.sources.employerRates.checked}}). Supports: the tax year's dates; the Personal Allowance; the Income Tax bands for England and Northern Ireland, Scotland and Wales; the National Insurance thresholds and rates; the student loan and Postgraduate Loan thresholds and rates.
- [{{result.sources.incomeTaxRates.title}}](https://www.gov.uk/income-tax-rates) ({{result.sources.incomeTaxRates.authority}}; checked {{result.sources.incomeTaxRates.checked}}). Supports: the bands for England and Northern Ireland as gross income; the Personal Allowance taper and where it reaches zero.
- [{{result.sources.scottishIncomeTax.title}}](https://www.gov.uk/scottish-income-tax) ({{result.sources.scottishIncomeTax.authority}}; checked {{result.sources.scottishIncomeTax.checked}}). Supports: Scotland's bands as gross income.
- [{{result.sources.welshIncomeTax.title}}](https://www.gov.uk/welsh-income-tax) ({{result.sources.welshIncomeTax.authority}}; checked {{result.sources.welshIncomeTax.checked}}). Supports: the bands for Wales.
- [{{result.sources.nationalInsurance.title}}](https://www.gov.uk/national-insurance/how-much-you-pay) ({{result.sources.nationalInsurance.authority}}; checked {{result.sources.nationalInsurance.checked}}). Supports: the National Insurance rates, as a cross-check.
- [{{result.sources.studentLoanRepayments.title}}](https://www.gov.uk/repaying-your-student-loan/what-you-pay) ({{result.sources.studentLoanRepayments.authority}}; checked {{result.sources.studentLoanRepayments.checked}}). Supports: repayments on income before tax, rounded down to whole pounds; the threshold to use with more than one plan; the thresholds and rates, as a cross-check.
- [{{result.sources.pensionTaxRelief.title}}](https://www.gov.uk/tax-on-your-private-pension/pension-tax-relief) ({{result.sources.pensionTaxRelief.authority}}; checked {{result.sources.pensionTaxRelief.checked}}). Supports: net pay arrangements and relief at source, and the basic rate of relief the scheme claims.
- [{{result.sources.adjustedNetIncome.title}}](https://www.gov.uk/guidance/adjusted-net-income) ({{result.sources.adjustedNetIncome.authority}}; checked {{result.sources.adjustedNetIncome.checked}}). Supports: how relief at source contributions count for the Personal Allowance taper.
- [{{result.sources.employerFurtherGuide.title}}](https://www.gov.uk/government/publications/cwg2-further-guide-to-paye-and-national-insurance-contributions/2026-to-2027-employer-further-guide-to-paye-and-national-insurance-contributions) ({{result.sources.employerFurtherGuide.authority}}; checked {{result.sources.employerFurtherGuide.checked}}). Supports: net pay pension contributions come off pay for Income Tax but not for National Insurance; rounding National Insurance to the nearest penny, an exact half penny down.

## Your numbers stay on your device

The calculation runs in your browser. Nothing you enter is sent to us. The tax rules load as a file from this site after the page opens, and that request carries nothing you entered. The page address stores your inputs after a # sign, which browsers never send to a server, so you can copy the link to share the same calculation or to come back to it.
