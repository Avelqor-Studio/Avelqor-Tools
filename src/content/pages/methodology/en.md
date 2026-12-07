---
title: "Methodology: How Avelqor Tools Calculates Results"
description: "How Avelqor Tools checks its calculators, file tools and QR codes: tested formulas, examples computed from the tool's code, dated sources and browser tests."
h1: "Methodology"
summary: "Every tool's logic has automated tests, checked against independent references where they exist. Worked examples are computed by the tool's own code when the page is built. Finance pages state their method and assumptions and link dated sources. A change goes live only after it passes these tests."
updated: 2026-11-14
draft: false
---

## Tested logic

Each tool's calculation or file handling lives in its own module with automated tests. Where a published reference exists, the tests compare our results with it. For example, the finance formulas are checked against Microsoft's documented examples for the spreadsheet functions FV, PMT, NPER and PV.

A change that breaks a test can't be published.

## Worked examples come from the code

Each tool page has a worked example. Its results are not typed by hand. They are computed when the page is built, by the same code the tool runs in your browser. When that code changes, the example changes with it.

## Money and rounding

- The finance calculators work in any currency. Choosing a currency changes how amounts are written. It never converts money.
- Amounts are rounded to the currency's smallest unit, such as cents, yen or fils.
- When a calculator tells you how much to pay or save, it rounds up, so the amount reaches the goal.
- Rates in the examples and default values are examples, not forecasts or recommendations.
- No calculator assumes the tax rules, schemes or defaults of one country, unless the page says it is for that country.

## Method, assumptions and sources

Each finance page shows its formula, says what the calculator assumes and lists its limits. Each page links its sources with the date they were checked, and uses official sources where they exist.

## File tools

The EXIF remover reads each cleaned file again from the start. The download appears only if nothing is left but the orientation and the color profile. If anything else remains, or part of the file can't be read, the download is blocked and the tool says what it found.

Automated tests run sample photos with location data and Content Credentials through the tool and read the downloads again to confirm that nothing is left.

## QR codes

Automated tests download the codes the QR tools make and read them back with an independent QR decoder. A test passes only if the decoded content matches what was entered, including special characters in WiFi names and passwords.

## Browser tests

Before a change is published, automated tests run every tool page in Chromium, Chrome's engine, at a desktop and a mobile screen size, and in WebKit, Safari's engine, at a desktop screen size. They check that the tool works, that no network request carries your files or inputs, and that automated accessibility checks find no errors. A separate test checks, on a calculator page and on the EXIF remover, that the browser is left with no cookie and nothing in storage but your theme choice.

## Human review

Suliaman İbrahim decides what is published. A change goes live only after it passes the tests above.

## Updates and corrections

A page's date changes when its content changes in a way that matters to you, not for small edits. If you find a mistake, email [contact@avelqor.com](mailto:contact@avelqor.com). The [About page](/about/) explains how corrections are handled.
