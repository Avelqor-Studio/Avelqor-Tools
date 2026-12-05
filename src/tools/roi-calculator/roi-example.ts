import { CURRENCY_CODES } from "../../lib/finance/currency";
import { calculateRoi } from "../../lib/finance/roi";
import { exampleReader } from "../loan-calculator/example-inputs";
import type { ToolExample } from "../types";

// The ROI page's worked example: the page shows the figures of the frontmatter
// `example`, so no number in the copy is typed by hand. Amounts are written in the
// example's own `currency` input, which each locale's page sets (EUR in English, SAR in Arabic)
// and which must be one of the calculator's currencies. `result.*` is the example's
// ROI; `result.other.*` a second investment of the same amount returning `otherReturned` over
// `otherYears` (the FAQ on comparing investments); `result.loss.*` the example's investment
// returning `lossReturned` (the FAQ on a negative ROI).

const KEYS = [
  "invested",
  "returned",
  "years",
  "months",
  "currency",
  "otherReturned",
  "otherYears",
  "lossReturned",
] as const;

// Written in the example's own `currency` input (exampleResolver); EUR stands in here.
const money: Intl.NumberFormatOptions = { style: "currency", currency: "EUR" };
// Percent units (35 means 35 %), so "unit" and not "percent", which would print 3,500 %.
const percent: Intl.NumberFormatOptions = {
  style: "unit",
  unit: "percent",
  maximumFractionDigits: 2,
};

export const roiExample: ToolExample = {
  compute: (inputs) => {
    const read = exampleReader(inputs, KEYS, "ROI calculator", CURRENCY_CODES);
    const base = {
      invested: read.number("invested"),
      returned: read.number("returned"),
      years: read.number("years", 0),
      months: read.number("months", 0),
      currency: read.currency(),
    };
    return {
      ...calculateRoi(base),
      other: calculateRoi({
        ...base,
        returned: read.number("otherReturned"),
        years: read.number("otherYears"),
        months: 0,
      }),
      loss: calculateRoi({ ...base, returned: read.number("lossReturned") }),
    };
  },
  formats: {
    ...Object.fromEntries(
      ["invested", "returned", "otherReturned", "lossReturned"].map((key) => [
        `example.${key}`,
        money,
      ]),
    ),
    ...Object.fromEntries(
      ["result", "result.other", "result.loss"].flatMap((path) => [
        [`${path}.gain`, money],
        [`${path}.roi`, percent],
        [`${path}.annual`, percent],
      ]),
    ),
  },
};
