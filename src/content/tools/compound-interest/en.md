---
title: "Compound Interest Calculator with Monthly Contributions"
description: "Calculate compound interest with monthly contributions. See the final balance, total interest and a yearly schedule, then download it as CSV or copy a link."
h1: "Compound Interest Calculator"
subtitle: "See how your savings grow with monthly contributions: final balance, interest earned and a yearly schedule."
primaryKeyword: "compound interest calculator"
directAnswer: "Compound interest is interest earned on your starting balance and on the interest already added to it. To calculate it, enter your initial deposit, monthly contribution, annual interest rate, compounding frequency and number of years. The calculator shows the final balance, the total you paid in and the interest earned, with a schedule for every year."
updated: 2026-11-14
example:
  initialDeposit: 10000
  monthlyContribution: 100
  annualRate: 5
  compounding: "monthly"
  years: 10
  months: 0
  timing: "end"
  contributionIncrease: 0
workedExample:
  inputs:
    - label: "Initial deposit (US dollars)"
      value: "{{example.initialDeposit}}"
    - label: "Monthly contribution (US dollars)"
      value: "{{example.monthlyContribution}}"
    - label: "Annual interest rate"
      value: "{{example.annualRate}}"
    - label: "Compounding"
      value: "{{example.compounding}}"
    - label: "Length"
      value: "{{example.years}} years"
    - label: "Contribution timing"
      value: "{{example.timing}} of each month"
  results:
    - label: "Final balance"
      value: "{{result.finalBalance}}"
    - label: "Total contributions (initial deposit included)"
      value: "{{result.totalContributions}}"
    - label: "Total interest"
      value: "{{result.totalInterest}}"
faq:
  - q: "What is compound interest and how does it work?"
    a: "Compound interest is interest paid on both your deposits and the interest earned so far. Each period's interest is added to the balance, so the next period's interest is calculated on a larger amount. With {{example.initialDeposit}} at {{example.annualRate}} and {{example.monthlyContribution}} added every month, the balance after {{example.years}} years is {{result.finalBalance}}, of which {{result.totalInterest}} is interest."
  - q: "How do you calculate compound interest with monthly contributions?"
    a: "Work month by month. Convert the annual rate to an equivalent monthly rate, add each month's interest to the balance and add the contribution at the end (or the start) of the month. The formula section above shows the exact steps. The calculator runs this loop for every month, so you only enter the numbers."
  - q: "How do I calculate compound interest in Excel or Google Sheets?"
    a: "Use the FV function. For monthly compounding with deposits at the end of each month, enter =FV(rate/12, years*12, -payment, -deposit). Add 1 as the last argument if you pay at the start of the month. For other compounding frequencies, replace rate/12 with the equivalent monthly rate, (1+rate/n)^(n/12)-1. The schedule's CSV download opens in both programs so you can compare line by line."
  - q: "Does it matter if I contribute at the beginning of the month?"
    a: "Yes, but only a little. A contribution paid at the start of the month earns one more month of interest than one paid at the end. For the worked example, paying at the start gives {{result.compare.startOfMonth.finalBalance}} instead of {{result.finalBalance}}. Choose the option that matches when your money really arrives in the account."
  - q: "Daily vs monthly compounding: how much difference does it make?"
    a: "Little. With the worked example's inputs, annual compounding ends at {{result.compare.annually.finalBalance}}, quarterly at {{result.compare.quarterly.finalBalance}}, monthly at {{result.finalBalance}} and daily at {{result.compare.daily.finalBalance}}. The rate, the length of time and your contributions matter far more than the frequency."
  - q: "Why is my result different from my bank's?"
    a: "Banks can differ in small ways: how often interest is credited, whether they use 365 or 360 days, when a deposit starts earning, how they round each period and which fees or taxes apply. This calculator rounds only the numbers it shows, uses a fixed rate and ignores fees, taxes and inflation. Treat the result as an estimate and check the account's own terms."
  - q: "Can I add withdrawals to the calculation?"
    a: "No. The calculator models deposits only. A withdrawal lowers the balance that earns interest in every later month, so subtracting it from the final result is not enough. In a spreadsheet, =FV(rate/12, years*12, withdrawal, -deposit) gives the balance with a fixed monthly withdrawal and monthly compounding. To see how long savings last with a monthly withdrawal, use the retirement calculator."
  - q: "Can the interest rate change over time?"
    a: "Not in this calculator. It uses one fixed annual rate for the whole period. To compare a higher and a lower rate, run it twice, or change the rate and read the new total. In practice, savings rates and investment returns can change from year to year."
---

Start with {{example.initialDeposit}} and add {{example.monthlyContribution}} a month at {{example.annualRate}}. After {{example.years}} years the balance is {{result.finalBalance}}. {{result.totalInterest}} of it is interest you never paid in. The longer the money stays invested, the larger that share gets.

Use it as a savings calculator: enter what you have saved, what you add each month and your account's interest rate to see how your savings grow. For shares and funds, where you expect a yearly return rather than interest, use the [investment calculator](/investment-calculator/). To find how much to save each month for a target, use the [savings goal calculator](/savings-goal-calculator/), and to plan an income after you stop working, the [retirement calculator](/retirement-calculator/).

## How to use the calculator

1. Enter your Initial deposit and your Monthly contribution.
2. Enter the Annual interest rate (%) and choose how often it is compounded under Compounding.
3. Set the number of Years (add Extra months (optional) if needed) and choose when Contributions are paid: at the end or at the start of each month.
4. Read the Results: Final balance, Total contributions and Total interest. Open the Schedule for each year or month, then select Download yearly CSV or Copy link.

## How it works

The calculator runs month by month. In each month it adds interest to the balance and then adds your contribution: at the end of the month by default, or at the start if you choose that option. At the end it reports the final balance, the total you paid in (initial deposit included) and the interest earned, and it lists every year of the schedule. Switch the schedule to months to see each one.

Unless interest compounds monthly, the calculator does not divide the annual rate by 12. It converts it to an equivalent monthly rate, so your balance grows by the same factor over a year as it would with the chosen frequency. With monthly compounding, the monthly rate is the annual rate divided by 12.

Compounding frequency means how many times a year interest is added: annually (1), twice a year (2), quarterly (4), monthly (12) or daily (365).

## The formula

For a lump sum with no contributions, the balance after *t* years is:

A = P × (1 + r / n)^(n × t)

- **P** is the initial deposit.
- **r** is the annual interest rate as a decimal (5% is 0.05).
- **n** is the number of compounding periods a year.
- **t** is the number of years.

If interest compounded continuously, the formula would become A = P × e^(r × t). Daily compounding is already very close to that limit.

With monthly contributions, the calculator uses the equivalent monthly rate *i*:

i = (1 + r / n)^(n / 12) − 1

For *m* months and a monthly contribution *C* paid at the end of each month, the final balance is:

Balance = P × (1 + i)^m + C × ((1 + i)^m − 1) / i

Paying at the start of each month multiplies the contribution part, C × ((1 + i)^m − 1) / i, by (1 + i). When the rate is 0%, there is no interest and the balance equals the money you paid in. The calculator's results match the spreadsheet function FV for these cases, and its tests check them.

The calculator keeps full precision during the calculation and rounds only when it shows a number or exports the CSV file.

## Compound vs simple interest

Simple interest is paid only on the money you put in: I = P × r × t. Compound interest is also paid on interest already added, so the gap between the two grows every year. A quick check is the rule of 72: divide 72 by the annual rate in percent to estimate how many years money takes to double. At 6% a year that is about 12 years. The exact figure with annual compounding is 11.9 years.

## Compounding frequency

The number of compounding periods changes the result less than most people expect. For the worked example's inputs:

| Compounding | Final balance |
| --- | --- |
| Annually | {{result.compare.annually.finalBalance}} |
| Quarterly | {{result.compare.quarterly.finalBalance}} |
| Monthly | {{result.finalBalance}} |
| Daily | {{result.compare.daily.finalBalance}} |

Daily compounding uses 365 days a year. Pick the frequency your account states.

## More examples

**A lump sum with no contributions.** {{example.initialDeposit}} at {{example.annualRate}} compounded annually for {{example.years}} years grows to {{result.compare.lumpSum.finalBalance}}. All {{result.compare.lumpSum.totalInterest}} of the increase is interest.

**Contributions at the start of the month.** The same inputs as the worked example, with each {{example.monthlyContribution}} paid at the start of the month, end at {{result.compare.startOfMonth.finalBalance}}. You still pay in {{result.compare.startOfMonth.totalContributions}}, so the extra comes from one more month of interest on each contribution.

## What the calculator assumes

- The rate is a fixed nominal annual rate for the whole period.
- Contributions are the same every month, unless you enter a yearly contribution increase, which applies from the 13th month on.
- With annual, twice-a-year or quarterly compounding, each contribution starts earning interest month by month at the equivalent monthly rate, not only from the next compounding date. Some banks pay nothing on new deposits until the next compounding date, so their balance can be a little lower.
- Taxes, fees and inflation are not included.
- The currency list changes only how amounts are written. It does not convert money.
- Results are estimates for planning. They are not financial advice, and real accounts may differ in how and when they credit interest.

## Sources

- [Compound Interest Calculator](https://www.investor.gov/financial-tools-calculators/calculators/compound-interest-calculator) (Investor.gov, U.S. Securities and Exchange Commission; an official calculator to cross-check results; accessed 2026-11-14)
- [FV function](https://support.microsoft.com/en-us/office/fv-function-2eef9f44-a084-4c61-bdd8-4fe4bb1b71b3) (Microsoft Support; the spreadsheet function the Excel answer uses; accessed 2026-11-14)
- [FV](https://support.google.com/docs/answer/3093224) (Google Docs Editors Help; the same function in Google Sheets; accessed 2026-11-14)

## Your numbers stay on your device

The calculation runs in your browser. Nothing you enter is sent to us. The page address stores your inputs after a # sign, which browsers never send to a server, so you can copy the link to share the same calculation or to come back to it.
