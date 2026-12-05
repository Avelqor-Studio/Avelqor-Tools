---
title: "Inflation Calculator: What Money Was Worth Then and Now"
description: "See what money from one month is worth in another in US dollars, euros or pounds, from official consumer price index (CPI) data. Free, in your browser."
h1: "Inflation Calculator"
subtitle: "Find what an amount from one month is worth in another, from the official consumer price index of its currency."
primaryKeyword: "inflation calculator"
directAnswer: "An inflation calculator shows what an amount of money from one month is worth in another, based on how much prices changed in between. This one uses the official monthly consumer price index for US dollars (BLS), euros (Eurostat) and pounds sterling (ONS), and gives the value, the total change in prices and the average yearly rate."
updated: 2026-11-23
example:
  amount: 100
  from: "2000-01"
  to: "2026-10"
workedExample:
  inputs:
    - label: "Amount"
      value: "{{example.amount}}"
    - label: "From"
      value: "{{result.from}}"
    - label: "To"
      value: "{{result.to}}"
  results:
    - label: "US dollars, value"
      value: "{{result.usd.value}}"
    - label: "US dollars, yearly rate"
      value: "{{result.usd.annual}}"
    - label: "Euros, value"
      value: "{{result.eur.value}}"
    - label: "Euros, yearly rate"
      value: "{{result.eur.annual}}"
    - label: "Pounds, value"
      value: "{{result.gbp.value}}"
    - label: "Pounds, yearly rate"
      value: "{{result.gbp.annual}}"
    - label: "US dollars, from the To month back to the From month"
      value: "{{result.back.value}}"
faq:
  - q: "Why does the euro data start in 1996?"
    a: "Eurostat's index for the euro area starts in January 1996. The euro itself was launched in January 1999, and euro notes and coins came in 2002. For months before 1999 the calculator applies the euro area index to the amount as you enter it. It does not convert a former national currency such as the Deutsche Mark or the French franc, and nobody paid those prices in euros. To start from such an amount, divide it by its fixed euro conversion rate first, for example {{result.euro.dem}} Deutsche Mark or {{result.euro.frf}} French francs to the euro. The result still follows the euro area index, not that country's own prices. The calculator says so when one of your months is that early."
  - q: "Why can't I choose October 2025 for US dollars?"
    a: "The U.S. Bureau of Labor Statistics published no all-items consumer price index for October 2025, because the 2025 lapse in appropriations stopped its price collection that month. The calculator leaves that month out instead of guessing a value from the months around it. Choose September or November 2025 instead."
  - q: "What does the average yearly rate show?"
    a: "It is the steady yearly rise in prices that adds up to the same total change over the whole period. From {{result.from}} to {{result.to}}, US prices changed by {{result.usd.change}} in total, an average of {{result.usd.annual}} a year. The rate is shown for periods of 12 months or more."
  - q: "Can I work out what money today was worth in the past?"
    a: "Yes. Choose a To month before the From month. For example, {{result.back.amount}} in {{result.to}} had the same buying power as {{result.back.value}} in {{result.from}}, by the US consumer price index. The change in prices is then negative, because it runs from the later month back to the earlier one."
  - q: "Which price index does each currency use?"
    a: "US dollars use the BLS consumer price index for all urban consumers (CPI-U). Euros use Eurostat's harmonized index of consumer prices (HICP) for the euro area. Pounds use the ONS consumer price index (CPI). Each result uses one official series only; series are never mixed."
  - q: "How often is the price data updated?"
    a: "Once a month, after the agencies publish the figures for the month before. They usually publish around the middle of the following month, each on its own calendar, and Eurostat publishes January's figures in late February. Each currency shows its own latest month, because the agencies publish on different days. The data now runs through {{result.data.usd.through}} for US dollars, {{result.data.eur.through}} for euros and {{result.data.gbp.through}} for pounds."
  - q: "Why is my result different from another inflation calculator?"
    a: "Calculators can use different data. Some use yearly averages instead of monthly figures, a different index such as the UK retail prices index (RPI), or a different area. This one compares the two months you choose in one official monthly index per currency, exactly as the agency published it."
  - q: "Can this calculator show future inflation?"
    a: "No. It uses only published index values, so the latest month is the newest figure from each agency. To see what a future amount is worth in today's money at an inflation rate you choose, use the investment calculator or the retirement calculator."
---

Inflation is the rise in prices over time, so the same amount of money buys less. By the US index, {{result.usd.amount}} in {{result.from}} had the same buying power as {{result.usd.value}} in {{result.to}}. Over the same months, {{result.eur.amount}} became {{result.eur.value}} by the euro area index, and {{result.gbp.amount}} became {{result.gbp.value}} by the UK index.

## How to use the calculator

1. Enter the Amount.
2. Choose the Currency: US dollar, euro or pound sterling. Each has its own official price index.
3. Under From, choose the month and year the amount is from. Under To, choose the month and year to compare it with. A To month before the From month goes back in time.
4. Read the Results: the value in the To month, the change in prices and, for 12 months or more, the average yearly rate. Under the results, the page shows how far that currency's data runs and where it comes from. Select Copy link to share the calculation.

## How it works

A consumer price index tracks the prices of a basket of goods and services that households buy, month by month. Each agency updates what is in the basket, and how much each item counts, from time to time. The calculator takes the index value of the From month and of the To month from the same official series and scales your amount by their ratio: if the index doubled, the amount doubles.

Each series has its own base, the period it sets to 100: {{result.data.usd.base}} for US dollars, {{result.data.eur.base}} for euros and {{result.data.gbp.base}} for pounds. Only the ratio of two months of one series is used, so the base doesn't change the result, and figures from different series are never mixed.

The index values are used exactly as each agency published them. A month without a published value can't be chosen: for US dollars, October 2025 has no value, because the U.S. Bureau of Labor Statistics did not publish one. The calculator never fills a missing month from its neighbors. Each currency's months run from the first month its agency published to the latest one in the data, which can differ between currencies.

## How to calculate inflation from the CPI

With the index value *I* of the From month and the To month, and *n* the number of months from one to the other:

- Value in the To month = amount × I(To) / I(From)
- Change in prices = I(To) / I(From) − 1
- Average yearly rate = (I(To) / I(From))^(12 / n) − 1

The value is rounded half up to the cent. The change and the yearly rate are shown in percent, rounded half up to 2 decimal places. When the To month comes first, *n* is negative, so the yearly rate is the same as forward: the rate from the earlier month to the later one.

## Limits

- A price index measures the average change in what households pay. Your own costs can rise faster or slower, depending on what you buy and where.
- Each index covers one area: the U.S. city average for US dollars, the euro area for euros and the United Kingdom for pounds sterling. The euro area index follows the area as its membership changed, from 11 countries in 1999 to 21 from 2026.
- The euro area index starts in January 1996, but the euro was launched in January 1999 and euro notes and coins came in 2002. Before 1999, a euro result applies the euro area index to the amount as entered: no former national currency is converted.
- The UK consumer price index started in January 1996. The ONS figures for 1988 to 1995 are historical estimates, and ONS says to treat them with some caution.
- The currency picks the price index and how amounts are written. Nothing is converted between currencies.
- Amounts go from 0.01 to 1,000,000,000.
- Results are estimates based on official statistics. They are not financial advice.

## Sources

- **US dollar (USD).** {{result.data.usd.attribution}}: [{{result.data.usd.series}}](https://data.bls.gov/timeseries/CUUR0000SA0). Base {{result.data.usd.base}}; months {{result.data.usd.first}} to {{result.data.usd.through}}; latest figure published {{result.data.usd.published}}; data retrieved {{result.data.usd.retrieved}}. BLS publications are in the public domain ([BLS copyright information](https://www.bls.gov/opub/copyright-information.htm)).
- **Euro (EUR).** {{result.data.eur.attribution}}: [{{result.data.eur.series}}](https://ec.europa.eu/eurostat/databrowser/view/prc_hicp_minr/default/table), DOI [10.2908/prc_hicp_minr](https://doi.org/10.2908/prc_hicp_minr). Base {{result.data.eur.base}}; months {{result.data.eur.first}} to {{result.data.eur.through}}; dataset last updated {{result.data.eur.published}}; data retrieved {{result.data.eur.retrieved}}. The results on this page are calculated from Eurostat's data: they are derived figures, not Eurostat's own, and Eurostat is not responsible for them or for how this page uses its data. Reuse is allowed when the source is acknowledged ([Eurostat copyright notice](https://ec.europa.eu/eurostat/web/main/help/copyright-notice)).
- **Pound sterling (GBP).** {{result.data.gbp.attribution}} Series: [{{result.data.gbp.series}}](https://www.ons.gov.uk/economy/inflationandpriceindices/timeseries/d7bt/mm23). Base {{result.data.gbp.base}}; months {{result.data.gbp.first}} to {{result.data.gbp.through}}; latest figure published {{result.data.gbp.published}}; data retrieved {{result.data.gbp.retrieved}}. Terms: [{{result.data.gbp.terms}}](https://www.nationalarchives.gov.uk/doc/open-government-licence/version/3/).
- [Our money](https://www.ecb.europa.eu/euro/intro/html/index.en.html) (European Central Bank; no date on the page; accessed 2026-11-23). Supports: the euro was launched on 1 January 1999 and euro cash was introduced on 1 January 2002; the fixed euro conversion rates of the former national currencies; the euro area countries and the year each adopted the euro.
- [2025 federal government shutdown impact on the Consumer Price Index](https://www.bls.gov/cpi/additional-resources/2025-federal-government-shutdown-impact-cpi-faq.htm) (U.S. Bureau of Labor Statistics; last modified 2026-09-16; accessed 2026-11-23). Supports: BLS could not collect October 2025 survey price data and did not issue an October 2025 CPI news release.
- [2025 lapse in appropriations: revised release dates](https://www.bls.gov/bls/2025-lapse-revised-release-dates.htm) (U.S. Bureau of Labor Statistics; last modified 2026-02-12; accessed 2026-11-23). Supports: BLS did not publish an all items index for October 2025.
- [About the CPI Inflation Calculator](https://www.bls.gov/data/inflation_calculator_inside.htm) (U.S. Bureau of Labor Statistics; no date on the page; accessed 2026-11-23). Supports: the BLS calculator uses the average consumer price index for each calendar year.
- [Consumer Prices Indices Technical Manual, 2019](https://www.ons.gov.uk/economy/inflationandpriceindices/methodologies/consumerpricesindicestechnicalmanual2019) (Office for National Statistics; last revised 2025-03-26; accessed 2026-11-23). Supports: the UK CPI was launched in January 1996, estimates are available back to 1988, and the historical CPI data should be treated with some caution.
- [HICP methodological metadata (prc_hicp_esms)](https://ec.europa.eu/eurostat/cache/metadata/en/prc_hicp_esms.htm) (Eurostat; metadata last updated 2026-02-04; accessed 2026-11-23). Supports: the full HICP is usually published 15 to 18 days after the end of the month, January's towards the end of February; the euro area index follows the area's changing membership; the weights are updated every year.
- [Inflation: Prices on the Rise](https://www.imf.org/en/publications/fandd/issues/series/back-to-basics/inflation) (International Monetary Fund, Finance & Development; published 2019-07-30; accessed 2026-11-14). Supports: inflation is the rate of increase in prices over a period; when incomes rise less than prices, purchasing power and real income fall.

## Your numbers stay on your device

The calculation runs in your browser. Nothing you enter is sent to us. The price index figures load as a file from this site after the page opens, and that request carries nothing you entered. The page address stores your inputs after a # sign, which browsers never send to a server, so you can copy the link to share the same calculation or to come back to it.
