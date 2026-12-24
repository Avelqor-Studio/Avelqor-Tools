---
title: "VAT Calculator: Add or Remove VAT (UK 20% or Any Rate)"
description: "Add or remove VAT on any amount: the UK 20% rate or any country's rate, with reverse VAT from a gross price. Net, VAT and gross figures, free in your browser."
h1: "VAT Calculator"
subtitle: "Add VAT to a net price or take it out of a gross price, at a country's official rate or at your own."
primaryKeyword: "vat calculator"
directAnswer: "To add VAT at the UK standard rate of {{result.vat.rate}}, multiply the net price by {{result.vat.multiplier}}, so {{result.add.net}} becomes {{result.add.gross}}. To remove VAT, divide the gross price by {{result.vat.multiplier}}, so {{result.remove.gross}} becomes {{result.remove.net}} again. This VAT calculator does both, at the rate of any country it lists or at a rate you enter."
updated: 2026-12-14
example:
  mode: "add"
  amount: 100
  country: "GB"
  rateType: "standard"
  currency: "GBP"
workedExample:
  inputs:
    - label: "Calculation"
      value: "{{result.mode}}"
    - label: "Country"
      value: "{{result.vat.country}}"
    - label: "Rate"
      value: "{{result.vat.rateLabel}}"
    - label: "Net amount"
      value: "{{result.add.net}}"
  results:
    - label: "VAT"
      value: "{{result.add.vat}}"
    - label: "Gross amount"
      value: "{{result.add.gross}}"
    - label: "Reverse VAT: from the gross amount"
      value: "{{result.remove.gross}}"
    - label: "Reverse VAT: the VAT in it"
      value: "{{result.remove.vat}}"
    - label: "Reverse VAT: back to the net amount"
      value: "{{result.remove.net}}"
faq:
  - q: "How do I remove VAT from a price?"
    a: "Divide the price including VAT by 1 plus the rate. At the UK standard rate of {{result.vat.rate}}, divide by {{result.vat.multiplier}}: {{result.remove.gross}} becomes {{result.remove.net}}, and the VAT in it is {{result.remove.vat}}. In the calculator, choose Remove VAT, enter the gross amount and read the net amount."
  - q: "Why can't I just take the VAT rate off a price that includes VAT?"
    a: "Because the rate is a percentage of the net price, not of the gross price. {{result.vat.rate}} of {{result.add.gross}} is {{result.mistake.off}}, which would leave {{result.mistake.wrong}}, but the net price was {{result.add.net}}. The VAT inside a gross price is the rate divided by 1 plus the rate: {{result.vat.fraction}} of the price at {{result.vat.rate}}, and {{result.vat.reducedFraction}} at {{result.vat.reduced}}."
  - q: "What are the VAT rates in the UK?"
    a: "The standard rate is {{result.vat.rate}} and applies to most goods and services. The reduced rate of {{result.vat.reduced}} applies to some goods and services, for example children's car seats and home energy. The zero rate of {{result.vat.zero}} applies, for example, to most food and children's clothes. Some things are exempt from VAT, such as postage stamps and financial and property transactions. These are HM Revenue & Customs' rates on GOV.UK, checked {{result.sources.gbHmrc.checked}}."
  - q: "Which countries' VAT rates does the calculator have?"
    a: "{{result.countries}} countries: the {{result.euCountries}} EU member states and {{result.otherCount}} others ({{result.others}}). For Japan the tax is the consumption tax. Each rate comes from the country's tax authority, or for EU countries from the European Commission. For a country that is not listed, choose Custom rate and enter its rate."
  - q: "Where do the rates come from, and how up to date are they?"
    a: "Each rate is copied from an official page or data service, and the lines it was read from are kept as evidence. EU rates come from the European Commission's Your Europe table and are kept only when the Commission's Taxes in Europe Database lists the same rate. Under the result, the calculator links to the source of the rate you chose and shows the date its rates were last checked. They are checked again every quarter."
  - q: "How does the calculator round VAT?"
    a: "It works out the VAT exactly and rounds only the VAT amount, half up, to the smallest unit of the currency: a cent or a penny, a whole yen, or a thousandth for currencies with three decimal places such as the Bahraini dinar and the Omani rial. The amount you entered stays as it is, and the third figure is that amount plus or minus the VAT, so the net amount and the VAT always add up to the gross amount. Your tax authority may have its own rules for rounding VAT on an invoice, so check them before you issue one."
  - q: "Can I use this calculator for US sales tax?"
    a: "No. There are no US rates here. In the United States, most states and municipalities charge a sales tax, each at its own percentages, and some items are taxed at a different rate or not at all. This page covers value added taxes only. You can still enter any percentage as a custom rate to add it to a price."
---

A VAT calculator adds VAT to a price or takes it back out. At the UK standard rate of {{result.vat.rate}}, a net price of {{result.add.net}} comes to {{result.add.gross}} with {{result.add.vat}} of VAT, and a gross price of {{result.remove.gross}} holds {{result.remove.vat}} of VAT on a net price of {{result.remove.net}}.

## How to use the calculator

1. Choose Add VAT to go from a net price to a gross price, or Remove VAT (reverse VAT) to go from a gross price back to the net price.
2. Enter the amount.
3. Choose the Country, then the Rate: the standard rate, or a reduced, super-reduced, parking or zero rate where that country has one. For any other country, choose Custom rate, then enter the rate and choose the currency.
4. Read the Results: the net amount, the VAT and the gross amount. Under them, the page names the source of the rate, links to it and shows when the rates were checked. Select Copy link to share the calculation.

## How it works

VAT (value added tax) is a tax added to most products and services sold by VAT-registered businesses. The price without VAT is the net price; the price with VAT included is the gross price. The calculator takes the rate of the country and rate type you choose, or the rate you enter, and works out the VAT on the net price or the VAT inside the gross price.

Rates are stored exactly as their sources write them, with up to {{result.rateDecimals}} decimal places, and amounts are worked out in whole cents, pennies or other smallest units, so no rounding error builds up. Only the VAT amount is rounded, half up, to the smallest unit of the currency. The amount you entered is never changed, and the third figure is that amount plus or minus the VAT, so the net amount and the VAT always add up to the gross amount.

## How to add VAT to a price

With the rate written as a decimal (the UK standard rate of {{result.vat.rate}} is {{result.vat.decimal}}):

- VAT = net price × rate
- Gross price = net price × (1 + rate)

At the UK standard rate, {{result.add.net}} × {{result.vat.multiplier}} = {{result.add.gross}}, of which {{result.add.vat}} is VAT.

## Reverse VAT calculator: remove VAT from a price

Choose Remove VAT to use the calculator as a reverse VAT calculator: enter the price that includes VAT and read the net price and the VAT inside it.

- Net price = gross price ÷ (1 + rate)
- VAT = gross price × rate ÷ (1 + rate)

So the VAT inside a gross price is the fraction rate ÷ (1 + rate) of it: {{result.vat.fraction}} at the UK standard rate of {{result.vat.rate}}, and {{result.vat.reducedFraction}} at the reduced rate of {{result.vat.reduced}}. From a gross price of {{result.remove.gross}}, the net price is {{result.remove.net}} at {{result.vat.rate}}, and {{result.reducedRemove.net}} at {{result.vat.reduced}}, with {{result.reducedRemove.vat}} of VAT.

**The common mistake: don't take {{result.vat.rate}} off the gross price.** The rate is a percentage of the net price. {{result.vat.rate}} of {{result.add.gross}} is {{result.mistake.off}}, and {{result.add.gross}} minus {{result.mistake.off}} is {{result.mistake.wrong}}, not the net price of {{result.add.net}}. Divide by {{result.vat.multiplier}} instead.

## Limits

- The calculator does the arithmetic for the rate you choose. Which rate applies to a sale depends on what is sold, to whom and where, under each country's rules.
- Exempt goods and services carry no VAT, which is not the same as the zero rate. In the UK, postage stamps and financial and property transactions are examples of exempt supplies.
- Only national rates are listed. Rates that apply only in some regions or territories of a country, and rates the two European Commission sources disagree on, are left out.
- A rate changes when a country's law changes. The date under the result shows when the rates were last checked.
- There are no US rates. In the United States, most states and municipalities charge a sales tax at their own percentages, which this page does not cover.
- Amounts go up to {{result.maxAmount}}. The currency changes how amounts are written and the smallest unit the VAT is rounded to. Nothing is converted between currencies.
- Results are for planning. They are not financial or tax advice.

To see what you keep from a sale, take the net price to the [profit margin calculator](/profit-margin-calculator/) or the [markup calculator](/markup-calculator/). More pricing tools are on the [Business calculators](/business/) page, and every tool is in [all tools](/tools/).

## Sources

Rates (each country's rates as read on the date given):

- [{{result.sources.gbHmrc.title}}](https://www.gov.uk/vat-rates) ({{result.sources.gbHmrc.authority}}; rates checked {{result.sources.gbHmrc.checked}}). Supports: the UK standard, reduced and zero rates and what they apply to; the exempt examples.
- [{{result.sources.euYoureurope.title}}](https://europa.eu/youreurope/business/taxation/vat/vat-rules-rates/index_en.htm) ({{result.sources.euYoureurope.authority}}; rates checked {{result.sources.euYoureurope.checked}}). Supports: the rates of the {{result.euCountries}} EU member states.
- [{{result.sources.euTedb.title}}](https://ec.europa.eu/taxation_customs/tedb/ws/) ({{result.sources.euTedb.authority}}; read {{result.sources.euTedb.checked}}). Supports: each EU rate, as a cross-check of the Your Europe table.
- [{{result.sources.noSkatteetaten.title}}](https://www.skatteetaten.no/en/rates/value-added-tax/) ({{result.sources.noSkatteetaten.authority}}; rates checked {{result.sources.noSkatteetaten.checked}}).
- [{{result.sources.chEstv.title}}](https://www.estv.admin.ch/en/vat-rates-switzerland) ({{result.sources.chEstv.authority}}; rates checked {{result.sources.chEstv.checked}}).
- [{{result.sources.isSkatturinn.title}}](https://www.skatturinn.is/english/companies/value-added-tax/) ({{result.sources.isSkatturinn.authority}}; rates checked {{result.sources.isSkatturinn.checked}}).
- [{{result.sources.aeFta.title}}](https://tax.gov.ae/en/taxes/vat.aspx) ({{result.sources.aeFta.authority}}; rates checked {{result.sources.aeFta.checked}}).
- [{{result.sources.bhNbr.title}}](https://www.nbr.gov.bh/vat_faqs) ({{result.sources.bhNbr.authority}}; rates checked {{result.sources.bhNbr.checked}}).
- [{{result.sources.omTaxAuthority.title}}](https://tms.taxoman.gov.om/portal/tax-rate) ({{result.sources.omTaxAuthority.authority}}; rates checked {{result.sources.omTaxAuthority.checked}}).
- [{{result.sources.jpNta.title}}](https://www.nta.go.jp/english/taxes/consumption_tax/01.htm) ({{result.sources.jpNta.authority}}; rates checked {{result.sources.jpNta.checked}}).

Other facts on this page:

- [How VAT works](https://www.gov.uk/how-vat-works) (HM Revenue & Customs, GOV.UK; no date on the page; accessed 2026-12-04). Supports: VAT is a tax added to most products and services sold by VAT-registered businesses.
- [State and local taxes](https://www.usa.gov/state-taxes) (USAGov; last updated 2025-12-11; accessed 2026-12-04). Supports: most states and municipalities in the United States have a sales tax and charge different percentages on different goods, or none on some items.
- [Global Financial Data Standards, ISO 4217 currency codes](https://www.six-group.com/en/products-services/financial-information/market-reference-data/data-standards.html) (SIX, maintenance agency for ISO 4217; accessed 2026-11-23). Supports: the currency codes and the smallest units amounts are rounded to.

## Your numbers stay on your device

The calculation runs in your browser. Nothing you enter is sent to us. The VAT rates load as a file from this site after the page opens, and that request carries nothing you entered. The page address stores your inputs after a # sign, which browsers never send to a server, so you can copy the link to share the same calculation or to come back to it.
