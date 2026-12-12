---
title: "Barcode Generator: UPC, EAN-13 and Code 128 to SVG or PNG"
description: "Free barcode generator and maker for UPC-A, EAN-13, EAN-8 and Code 128. Adds or checks the check digit. Download SVG or PNG. Runs in your browser, no sign-up."
h1: "Barcode Generator"
subtitle: "Make a UPC, EAN or Code 128 barcode from a number or text you already have, and download it as SVG or PNG."
primaryKeyword: "barcode generator"
directAnswer: "With this barcode generator, choose a type and enter your number or text; the barcode appears as you type. For UPC-A, EAN-13 or EAN-8, enter the product number assigned to you through GS1: leave out the last digit and the tool adds it, or type it to check it. Code 128 takes letters, digits and symbols. Download SVG or PNG. The tool draws barcodes; it does not issue numbers."
updated: 2026-12-12
example:
  label: "SKU-1042"
  ean: "629104150021"
  upc: "61414121022"
  short: "9638507"
  width: 3
workedExample:
  inputs:
    - label: "EAN-13, the number without its check digit (GS1's example)"
      value: "{{example.ean}}"
    - label: "UPC-A, the number without its check digit (GS1's example)"
      value: "{{example.upc}}"
    - label: "Code 128 text"
      value: "{{example.label}}"
  results:
    - label: "EAN-13 with its check digit"
      value: "{{result.ean.data}}"
    - label: "UPC-A with its check digit"
      value: "{{result.upc.data}}"
    - label: "Code 128 width, quiet zones included"
      value: "{{result.label.modules}} modules, {{result.label.pixels}} px at a Bar width of {{example.width}} px"
faq:
  - q: "Can I use these barcodes to sell products in stores?"
    a: "Only with a number that is yours to use. Barcodes for products sold in stores carry a number from a GS1 Company Prefix, which a company licenses from GS1. This tool draws the barcode for a number you already have. It does not issue numbers, and a number you make up is not registered to you."
  - q: "What is the difference between UPC and EAN?"
    a: "A UPC-A holds 12 digits and an EAN-13 holds 13. EAN-8 holds 8 digits."
  - q: "Why does it say my check digit is wrong?"
    a: "The last digit of an EAN or UPC number is worked out from the others, so it helps catch a number typed wrongly. The tool shows the digit it expects. If the number was assigned to you, check it against where it came from instead of changing the last digit."
  - q: "Which barcode should I use for inventory or shelf labels?"
    a: "Code 128, for labels used only inside your own business. It holds letters, digits, spaces and symbols, up to 80 characters here, and fits two digits into each character, so labels that are mostly digits come out shorter. GS1-128, the GS1 version used in distribution and logistics, needs a GS1 Company Prefix and is not made here."
  - q: "Can a barcode contain letters?"
    a: "Code 128 can: letters A to Z and a to z, digits, spaces and the symbols on a US keyboard. EAN-13, UPC-A and EAN-8 hold digits only."
  - q: "Why won't my barcode scan?"
    a: "Check the contrast first: dark bars on a white background. Keep the white margin on both sides, called the quiet zone, clear of text and edges. Bars printed too thin for the printer can merge, so try a wider bar width. A small PNG enlarged in another program blurs the bars: download it at the size you need, or use the SVG."
---

Choose a barcode type, type the number or text and the barcode updates as you type. When it looks right, download it as a PNG for documents and label software, or as an SVG for print and design work. It works as a barcode maker for product numbers you already have and for your own labels.

## How to make a barcode

1. Choose the Barcode type: Code 128 for text and your own labels, or EAN-13, UPC-A or EAN-8 for a product number.
2. Type the Text or Number. For a product number, leave out the last digit and the tool adds it, or type it and the tool checks it.
3. Set the Bar width (px) and the Bar height (px), and choose whether to Show the text under the bars.
4. Select Download PNG or Download SVG. Copy link puts your text and settings in a link.

## Which barcode type to use

| Type | What it holds | Number it carries |
| --- | --- | --- |
| UPC-A | 12 digits, the last one a check digit | A GTIN-12 product number, mainly scanned at the retail point of sale |
| EAN-13 | 13 digits, the last one a check digit | A GTIN-13 product number |
| EAN-8 | 8 digits, the last one a check digit | A GTIN-8 product number |
| Code 128 | Letters, digits, spaces and symbols | Your own text: labels, stock and inventory |

UPC-E, ITF-14 and GS1-128 are not offered.

## Make a UPC barcode for a product

This UPC barcode generator draws UPC-A barcodes from a 12-digit number, a GTIN-12. Type the first 11 digits and the tool adds the check digit, or type all 12 to have it checked. GS1's own example, {{example.upc}}, becomes {{result.upc.data}}. The first and last digits print outside the bars, as on a product.

## Where retail barcode numbers come from

A barcode on a product sold in stores holds a number that identifies the product. Those numbers come from GS1: a company licenses a GS1 Company Prefix and gives each product its own number. Each variation of a product needs its own number. This tool draws the barcode for a number you already have. It does not issue or register numbers.

## How the check digit is calculated

The last digit of an EAN or UPC number is a check digit. It is worked out from the other digits, so it helps catch a number entered wrongly. GS1's method:

1. Starting from the rightmost digit before the check digit, multiply the digits by 3 and 1 in turn.
2. Add the results.
3. The check digit is what brings the sum up to the next multiple of 10, or 0 if it already is one.

For GS1's EAN-13 example {{example.ean}}, the sum is {{result.ean.sum}}, so the check digit is {{result.ean.check}}: {{result.ean.data}}. For the UPC-A example {{example.upc}}, the sum is {{result.upc.sum}}, so the check digit is {{result.upc.check}}: {{result.upc.data}}. An EAN-8 works the same way: {{example.short}} becomes {{result.short.data}}.

## Barcode or QR code?

A barcode holds a short number or text in one row of bars and is read by a scanner. A QR code is a square pattern that can hold more, such as a link or contact details, and most phone cameras read it. To make a QR code, use the [QR code generator](/qr-code-generator/).

## Printing a barcode that scans

- Print black bars on a white background.
- Keep the quiet zone, the white margin on each side, free of text and edges. The tool adds it to every download.
- If a printer blurs thin bars, raise the Bar width. In the worked example, the Code 128 label {{example.label}} is {{result.label.modules}} modules wide (a module is the width of the narrowest bar), so {{result.label.pixels}} px at a Bar width of {{example.width}} px.
- Use the SVG when the barcode will be printed large or resized: it stays sharp at any size.
- Scan a printed copy before you print many.

## Limits

- The tool checks the format and the check digit. It cannot tell whether a number is registered or whose it is.
- Code 128 takes up to 80 characters: letters A to Z and a to z, digits, spaces and the symbols on a US keyboard. Letters with accents and other scripts are not supported.
- The text under the bars uses your system's monospace font. Scanners read the bars, not the text.

## Your data stays on your device

Everything runs in your browser. The barcode is drawn on your device and the downloads are made there. Nothing you type is uploaded. Your text goes into the page address only when you select Copy link, after a # sign, a part browsers do not send to a server.

More tools for codes are on the [QR code and barcode tools](/qr/) page, and every tool is in [all tools](/tools/).

## Sources

- [How to Calculate a Check Digit](https://documents.gs1us.org/adobe/assets/deliver/urn:aaid:aem:77c80eac-d4e2-41b1-a80d-97739060e8f4/How-to-Calculate-a-Check-Digit.pdf) (GS1 US, PDF; accessed 2026-12-11). Supports: the weights 3 and 1, the sum, the next multiple of ten; the GTIN-13 example 629104150021 with check digit 3 and the GTIN-12 example 61414121022 with check digit 0.
- [Types of Barcodes](https://www.gs1us.org/upcs-barcodes-prefixes/barcode-types) (GS1 US; accessed 2026-12-11). Supports: UPC-A has 12 digits and is mainly used at the retail point of sale; EAN-13 has 13 digits; EAN-8 holds an 8-digit GTIN; GS1-128 needs a GS1 Company Prefix.
- [Get Your U.P.C. Barcodes from GS1 US](https://www.gs1us.org/upcs-barcodes-prefixes/get-started-guide) (GS1 US; accessed 2026-12-11). Supports: retail barcodes come from a licensed GS1 Company Prefix; each variation of each product needs its own barcode.
- [Check Digit Calculator](https://www.help.gs1us.org/check-digit-calculator) (GS1 US; accessed 2026-12-11). Supports: the check digit helps verify that a number was entered correctly; a GTIN-12 is the only GTIN used in a UPC-A barcode.
