---
title: "Australia Take-Home Pay Calculator: Salary After Tax"
description: "Free Australia take-home pay calculator: see your salary after income tax, the Medicare levy, HELP and salary sacrifice, per year, month, fortnight and week."
h1: "Australia Take-Home Pay Calculator"
subtitle: "Enter your gross pay to see what you take home after income tax, the Medicare levy and any study loan, per year, month, fortnight and week."
primaryKeyword: "australia take home pay calculator"
directAnswer: "This Australia take home pay calculator works out your salary after tax for the {{result.incomeYear.label}} income year. On {{example.pay}} a year, you pay {{result.year.incomeTax}} of income tax and {{result.year.medicareLevy}} of Medicare levy, so you take home {{result.year.takeHome}} a year, or {{result.fortnight.takeHome}} a fortnight. Your employer's super guarantee is paid on top."
updated: 2026-12-07
example:
  pay: 80000
  per: "year"
  studyLoan: false
  salarySacrifice: 0
  currency: "AUD"
workedExample:
  inputs:
    - label: "Gross pay a year (Australian dollars)"
      value: "{{example.pay}}"
    - label: "Income year"
      value: "{{result.incomeYear.label}}"
    - label: "Study loan"
      value: "{{result.studyLoan}}"
    - label: "Salary sacrifice to super"
      value: "{{example.salarySacrifice}}"
  results:
    - label: "Taxable income"
      value: "{{result.taxable}}"
    - label: "Income tax a year"
      value: "{{result.year.incomeTax}}"
    - label: "Medicare levy a year"
      value: "{{result.year.medicareLevy}}"
    - label: "Take-home pay a year"
      value: "{{result.year.takeHome}}"
    - label: "Take-home pay a month"
      value: "{{result.month.takeHome}}"
    - label: "Take-home pay a fortnight"
      value: "{{result.fortnight.takeHome}}"
    - label: "Take-home pay a week"
      value: "{{result.week.takeHome}}"
    - label: "Super guarantee, paid on top"
      value: "{{result.super.amount}}"
faq:
  - q: "How much is {{example.pay}} a year after tax in Australia?"
    a: "In the {{result.incomeYear.label}} income year, {{example.pay}} a year leaves {{result.year.takeHome}} after {{result.year.incomeTax}} of income tax and {{result.year.medicareLevy}} of Medicare levy: {{result.month.takeHome}} a month, {{result.fortnight.takeHome}} a fortnight or {{result.week.takeHome}} a week. That is for an Australian resident for tax purposes who claims the tax-free threshold, with no study loan and no salary sacrifice. Your employer also pays {{result.super.amount}} of super guarantee into your super fund, on top of that pay."
  - q: "Is super taken out of my take-home pay?"
    a: "No. Your employer pays the super guarantee into your super fund on top of your pay, so the calculator shows it under the result instead of taking it off. It is at least {{result.super.rate}} of your qualifying earnings, which include your pay for ordinary hours of work: on {{example.pay}}, that is {{result.super.amount}} a year. Once your qualifying earnings for the year reach the maximum contribution base of {{result.super.base}}, your employer can stop paying it for that year. Enter your salary without the super."
  - q: "How does salary sacrifice to super change my take-home pay?"
    a: "Salary you sacrifice goes into your super before tax, so it lowers your taxable income. Sacrificing {{result.sacrifice.amount}} of {{example.pay}} a year brings your taxable income down to {{result.sacrifice.taxable}}, and your income tax and Medicare levy fall by {{result.sacrifice.saved}}, so your take-home pay falls by {{result.sacrifice.cost}}, not by the whole amount. Your employer must still pay your super guarantee as though there was no salary sacrifice. Both count towards the concessional contributions cap, {{result.super.cap}} for {{result.incomeYear.label}}, and the calculator says when they add up to more."
  - q: "How much HECS-HELP or other HELP debt will I repay from my salary in {{result.incomeYear.label}}?"
    a: "Compulsory repayments of HELP and the other study and training loans are worked out on your repayment income: nothing up to {{result.loans.threshold}}, then {{result.loans.one.rate}} of each dollar over {{result.loans.one.over}}, {{result.loans.two.base}} plus {{result.loans.two.rate}} of each dollar over {{result.loans.two.over}}, and {{result.loans.topRate}} of your whole repayment income from {{result.loans.topFrom}}. On {{example.pay}} with no salary sacrifice, that is {{result.loans.repayment}} a year, leaving {{result.loans.takeHome}}. Repayment income includes salary you sacrifice to super, so salary sacrifice does not lower the repayment."
  - q: "Who gets the low income tax offset?"
    a: "Australian residents for tax purposes with a taxable income below {{result.offset.endsAt}}. The offset is {{result.offset.maximum}} on a taxable income of {{result.offset.fullUpTo}} or less. It then falls by {{result.offset.one.rate}} of each dollar above {{result.offset.one.over}}, to {{result.offset.two.base}} at {{result.offset.two.over}}, and by {{result.offset.two.rate}} of each dollar above that. It lowers the income tax you pay, never below zero, and any unused part is not refunded. The ATO works it out when you lodge your tax return; the calculator takes it off the year's income tax. On {{example.pay}}, there is none."
  - q: "Why does my payslip show a different amount of tax?"
    a: "The calculator works out the tax you owe for the whole income year at a steady pay, then divides it by 12, 26 or 52. Your employer withholds tax from each pay using the ATO's tax tables, in whole dollars, and the ATO works out the low income tax offset when you lodge, so on a lower income the tax withheld over a year can be more than the tax for the year. The difference is settled when you lodge your tax return. A payslip can also differ if your pay changes during the year, you are paid a bonus or overtime, you don't claim the tax-free threshold from this employer, or the year has an extra fortnightly or weekly payday."
  - q: "Does the calculator include the Medicare levy reduction for low incomes?"
    a: "No. On a low taxable income, the ATO reduces the Medicare levy or charges none. When these rules were checked on {{result.sources.medicareLowIncome.checked}}, the ATO's page on the reduction for low-income earners gave the thresholds for {{result.medicare.publishedFor}}, not {{result.incomeYear.label}}, so the calculator shows the full {{result.medicare.rate}} and says when your income may qualify. For tax withheld from {{result.incomeYear.from}}, the ATO's formulas take no levy on a taxable income of {{result.medicare.none}} or less and a reduced levy below {{result.medicare.below}}. The ATO works out any reduction when you lodge your tax return."
---

A take-home pay calculator, also called a salary calculator, pay calculator or tax calculator in Australia, turns your gross pay into what reaches your bank account. On {{example.pay}} a year in the {{result.incomeYear.label}} income year, income tax takes {{result.year.incomeTax}} and the Medicare levy {{result.year.medicareLevy}}, so you take home {{result.year.takeHome}}: {{result.month.takeHome}} a month, {{result.fortnight.takeHome}} a fortnight or {{result.week.takeHome}} a week. The calculator uses the ATO's rates for the {{result.incomeYear.label}} income year only, from {{result.incomeYear.from}} to {{result.incomeYear.to}}.

## How to use the calculator

1. Enter your gross pay: your salary or wages before tax, without the super your employer pays. Choose whether it is a yearly, monthly, fortnightly or weekly amount.
2. If you sacrifice part of your salary to super, enter the amount for the same period as your pay.
3. If you are repaying a HELP loan, such as HECS-HELP, or another study and training loan, tick the box.
4. Read your take-home pay a year, a month, a fortnight and a week, and the breakdown of each deduction. Under it, the page shows your super guarantee, the income year and the ATO pages the rates come from, with the date each was checked. Select Copy link to keep the calculation.

## How it works

The calculator starts from your gross pay for the year. A monthly figure is multiplied by 12, a fortnightly one by 26 and a weekly one by 52: the ATO's withholding formulas are based on 26 fortnightly and 52 weekly pays a year.

**Salary sacrifice.** Salary you sacrifice to super is not counted as assessable income, so your taxable income is your gross pay less the sacrifice. Your super guarantee is still worked out on your pay before the sacrifice. The sacrifice is a reportable super contribution, so it is part of your repayment income for a study loan.

**Income tax.** There is no tax on the first {{result.tax.free}} of taxable income, the tax-free threshold. Above it, the resident rates are {{result.tax.one.rate}} of each dollar over {{result.tax.one.over}}; {{result.tax.two.base}} plus {{result.tax.two.rate}} of each dollar over {{result.tax.two.over}}; {{result.tax.three.base}} plus {{result.tax.three.rate}} of each dollar over {{result.tax.three.over}}; and {{result.tax.four.base}} plus {{result.tax.four.rate}} of each dollar over {{result.tax.four.over}}. On {{example.pay}}, that is {{result.year.incomeTax}}.

**Low income tax offset.** On a taxable income of {{result.offset.fullUpTo}} or less, your income tax is reduced by {{result.offset.maximum}}. Above that, the offset falls by {{result.offset.one.rate}} of each dollar over {{result.offset.one.over}} and by {{result.offset.two.rate}} of each dollar over {{result.offset.two.over}}, until it reaches nothing at {{result.offset.endsAt}}. It can bring your income tax down to zero, not below.

**Medicare levy.** The levy is {{result.medicare.rate}} of your taxable income: {{result.year.medicareLevy}} on {{example.pay}}. On a low taxable income the ATO reduces it or charges none, but its page on the reduction did not yet give the thresholds for {{result.incomeYear.label}} when the rules were checked, so the calculator shows the full levy and says when your income may qualify.

**Study and training loans.** HELP and the other study and training loans share one set of thresholds. The compulsory repayment is worked out on your repayment income: nothing up to {{result.loans.threshold}}, {{result.loans.one.rate}} of each dollar over {{result.loans.one.over}}, {{result.loans.two.base}} plus {{result.loans.two.rate}} of each dollar over {{result.loans.two.over}}, and {{result.loans.topRate}} of your whole repayment income from {{result.loans.topFrom}}. On {{example.pay}}, the repayment would be {{result.loans.repayment}}.

**Super guarantee.** From {{result.incomeYear.from}}, your employer pays super guarantee for each payday: at least {{result.super.rate}} of your qualifying earnings, into your super fund, on top of your pay. The calculator takes the pay you enter as qualifying earnings, up to the maximum contribution base of {{result.super.base}} for the year, after which your employer can stop paying it. It is not part of your take-home pay, so it is shown under the result and never taken off. On {{example.pay}}, it is {{result.super.amount}}. To see what your super could grow to, try the [retirement calculator](/retirement-calculator/).

**Rounding.** Amounts are worked out exactly in cents, and each yearly line is rounded once to the nearest cent, an exact half cent down. Each monthly, fortnightly and weekly figure is the yearly figure divided by 12, 26 or 52 and rounded the same way, and the take-home pay is the gross pay minus the deductions, so every column adds up exactly.

## Limits

- The rates are for the {{result.incomeYear.label}} income year only, from {{result.incomeYear.from}} to {{result.incomeYear.to}}. Rates and thresholds can change for each income year.
- It is for an Australian resident for tax purposes for the full year who claims the tax-free threshold from this employer. It does not cover foreign residents, part-year residents or working holiday makers, who are taxed differently. It does not cover a second job either. For pay in the UK, use the [UK take-home pay calculator](/uk-take-home-pay-calculator/).
- It shows the full Medicare levy. The low-income reduction is not applied, because the ATO's page on it still gave the {{result.medicare.publishedFor}} thresholds when checked on {{result.sources.medicareLowIncome.checked}}. The Medicare levy surcharge, the reduction for families and exemptions are not included.
- The low income tax offset is the only offset included. The seniors and pensioners tax offset and other offsets are not.
- It is for employees paid a steady salary or wage. It does not include bonuses, overtime, allowances, fringe benefits, other income or deductions you claim in your tax return, and it does not cover sole traders.
- Repayment income for a study loan is your taxable income plus salary you sacrifice to super. Reportable fringe benefits, net investment losses and exempt foreign employment income also count towards it; the calculator does not include them.
- Salary sacrifice is to super only. The calculator compares your super guarantee and salary sacrifice with the general concessional contributions cap, but does not know about other contributions or unused cap amounts from earlier years, and does not include Division 293 tax or the tax your super fund pays on contributions.
- Monthly, fortnightly and weekly figures are the year divided by 12, 26 and 52. Your employer withholds tax with the ATO's tax tables, so your payslip can differ, and the difference is settled when you lodge your tax return.
- Pay goes up to {{result.maxPay}} a year, month, fortnight or week.
- Estimates for the {{result.incomeYear.label}} income year, for planning. They are not financial or tax advice. A payslip can differ.

For what your pay can do next, try the [savings goal calculator](/savings-goal-calculator/) or the [mortgage calculator](/mortgage-calculator/). More calculators are on the [Finance calculators](/finance/) page, and every tool is in [all tools](/tools/).

## Sources

Rates and rules for the {{result.incomeYear.label}} income year, each as read on the date given:

- [{{result.sources.residentRates.title}}](https://www.ato.gov.au/tax-rates-and-codes/tax-rates-australian-residents) ({{result.sources.residentRates.authority}}; checked {{result.sources.residentRates.checked}}). Supports: the tax-free threshold and the resident tax rates; the Medicare levy rate.
- [{{result.sources.medicareLevy.title}}](https://www.ato.gov.au/individuals-and-families/medicare-and-private-health-insurance/medicare-levy/what-is-the-medicare-levy) ({{result.sources.medicareLevy.authority}}; checked {{result.sources.medicareLevy.checked}}). Supports: the Medicare levy rate on taxable income, as a cross-check.
- [{{result.sources.medicareLowIncome.title}}](https://www.ato.gov.au/individuals-and-families/medicare-and-private-health-insurance/medicare-levy/medicare-levy-reduction/medicare-levy-reduction-for-low-income-earners) ({{result.sources.medicareLowIncome.authority}}; checked {{result.sources.medicareLowIncome.checked}}). Supports: the year the published low-income thresholds are for, and why the reduction is not applied.
- [{{result.sources.lowIncomeTaxOffset.title}}](https://www.ato.gov.au/individuals-and-families/income-deductions-offsets-and-records/tax-offsets/tax-offsets-a-m/low-income-tax-offset) ({{result.sources.lowIncomeTaxOffset.authority}}; checked {{result.sources.lowIncomeTaxOffset.checked}}). Supports: the low income tax offset and that it only reduces tax payable.
- [{{result.sources.studyLoans.title}}](https://www.ato.gov.au/tax-rates-and-codes/study-and-training-loan-minimum-repayment-income-and-rates) ({{result.sources.studyLoans.authority}}; checked {{result.sources.studyLoans.checked}}). Supports: the repayment thresholds and rates; what repayment income adds up.
- [{{result.sources.superGuarantee.title}}](https://www.ato.gov.au/tax-rates-and-codes/key-superannuation-rates-and-thresholds/super-guarantee) ({{result.sources.superGuarantee.authority}}; checked {{result.sources.superGuarantee.checked}}). Supports: the super guarantee rate and the maximum contribution base; the income year's dates.
- [{{result.sources.qualifyingEarnings.title}}](https://www.ato.gov.au/businesses-and-organisations/super-for-employers/paying-super-on-payday/what-payments-are-qualifying-earnings) ({{result.sources.qualifyingEarnings.authority}}; checked {{result.sources.qualifyingEarnings.checked}}). Supports: super guarantee on qualifying earnings, including salary sacrificed to super.
- [{{result.sources.salarySacrificeSuper.title}}](https://www.ato.gov.au/individuals-and-families/super-for-individuals-and-families/super/growing-and-keeping-track-of-your-super/how-to-save-more-in-your-super/salary-sacrificing-super) ({{result.sources.salarySacrificeSuper.authority}}; checked {{result.sources.salarySacrificeSuper.checked}}). Supports: salary sacrificed to super is not assessable income, is a reportable super contribution and does not reduce the super guarantee.
- [{{result.sources.salarySacrificeEmployees.title}}](https://www.ato.gov.au/individuals-and-families/jobs-and-employment-types/working-as-an-employee/salary-sacrificing-for-employees) ({{result.sources.salarySacrificeEmployees.authority}}; checked {{result.sources.salarySacrificeEmployees.checked}}). Supports: salary sacrifice reduces taxable income, as a cross-check.
- [{{result.sources.contributionsCaps.title}}](https://www.ato.gov.au/tax-rates-and-codes/key-superannuation-rates-and-thresholds/contributions-caps) ({{result.sources.contributionsCaps.authority}}; checked {{result.sources.contributionsCaps.checked}}). Supports: the general concessional contributions cap.
- [{{result.sources.concessionalCap.title}}](https://www.ato.gov.au/individuals-and-families/super-for-individuals-and-families/super/growing-and-keeping-track-of-your-super/caps-limits-and-tax-on-super-contributions/concessional-contributions-cap) ({{result.sources.concessionalCap.authority}}; checked {{result.sources.concessionalCap.checked}}). Supports: the concessional contributions cap, as a cross-check.
- [{{result.sources.taxTables.title}}](https://www.ato.gov.au/tax-rates-and-codes/tax-tables-overview) ({{result.sources.taxTables.authority}}; checked {{result.sources.taxTables.checked}}). Supports: the rates apply to the {{result.incomeYear.label}} income year.
- [{{result.sources.scheduleOneCoefficients.title}}](https://www.ato.gov.au/tax-rates-and-codes/payg-withholding-schedule-1-statement-of-formulas-for-calculating-amounts-to-be-withheld/coefficients-to-use-in-formulas-for-withholding-from-weekly-payments) ({{result.sources.scheduleOneCoefficients.authority}}; checked {{result.sources.scheduleOneCoefficients.checked}}). Supports: the Medicare thresholds built into withholding.
- [{{result.sources.scheduleOneFormulas.title}}](https://www.ato.gov.au/tax-rates-and-codes/payg-withholding-schedule-1-statement-of-formulas-for-calculating-amounts-to-be-withheld/using-a-formula) ({{result.sources.scheduleOneFormulas.authority}}; checked {{result.sources.scheduleOneFormulas.checked}}). Supports: 52 weekly and 26 fortnightly pays a year.
- [{{result.sources.scheduleOneWeeklyEarnings.title}}](https://www.ato.gov.au/tax-rates-and-codes/payg-withholding-schedule-1-statement-of-formulas-for-calculating-amounts-to-be-withheld/working-out-the-weekly-earnings) ({{result.sources.scheduleOneWeeklyEarnings.authority}}; checked {{result.sources.scheduleOneWeeklyEarnings.checked}}). Supports: how a monthly pay relates to weeks.
- [{{result.sources.taxTableFortnightly.title}}](https://www.ato.gov.au/tax-rates-and-codes/tax-table-fortnightly) ({{result.sources.taxTableFortnightly.authority}}; checked {{result.sources.taxTableFortnightly.checked}}). Supports: 26 fortnightly pays a year, as a cross-check.

## Your numbers stay on your device

The calculation runs in your browser. Nothing you enter is sent to us. The tax rules load as a file from this site after the page opens, and that request carries nothing you entered. The page address stores your inputs after a # sign, which browsers never send to a server, so you can copy the link to share the same calculation or to come back to it.
