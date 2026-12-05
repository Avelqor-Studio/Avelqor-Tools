// The inflation page's worked example: the page shows the figures of the
// frontmatter `example`, so no number in the copy is typed by hand. One amount and two
// months, run in each currency, plus the same amount taken back in time in US dollars. `result.data`
// carries each series' dates and credit line from the dataset's metadata, for the Sources section,
// so the copy can't drift from the data. Build only: the dataset is loaded once on the server.
import { cpiValue, loadCpiDataset } from "../../data/cpi";
import {
  calculateInflation,
  INFLATION_CURRENCIES,
  type InflationCurrency,
  type InflationResult,
} from "../../lib/finance/inflation";
import { exampleReader } from "../loan-calculator/example-inputs";
import type { ToolExample } from "../types";
import { monthName } from "./inflation-tool";

const dataset = await loadCpiDataset();

const KEYS = ["amount", "from", "to"] as const;

/**
 * Fixed euro conversion rates of two former national currencies, per euro, for the euro FAQ: ECB
 * "Our money" (fixed euro conversion rates) and Council Regulation (EC) No 2866/98.
 */
const EURO_CONVERSION = { dem: 1.95583, frf: 6.55957 } as const;
/** The rates exactly as fixed: 5 decimals, no grouping. */
const rate: Intl.NumberFormatOptions = {
  minimumFractionDigits: 5,
  maximumFractionDigits: 5,
  useGrouping: false,
};
const lower = (code: InflationCurrency) => code.toLowerCase();

function run(currency: InflationCurrency, amount: number, from: string, to: string) {
  const series = dataset.currencies[currency];
  const at = (period: string) => {
    const value = series ? cpiValue(series, period) : undefined;
    if (typeof value !== "number") throw new Error(`no ${currency} index value for ${period}`);
    return value;
  };
  const result: InflationResult = calculateInflation(
    { amount, currency, from, to },
    { from: at(from), to: at(to) },
  );
  return {
    amount: result.amount,
    value: result.value,
    change: result.change,
    annual: result.annual,
  };
}

/** Each series' dates and credit line, as stored: `result.data.usd.through` and so on. */
function sources() {
  return Object.fromEntries(
    INFLATION_CURRENCIES.map((code) => {
      const source = dataset.currencies[code]?.source;
      if (!source) throw new Error(`The CPI dataset has no ${code} series`);
      return [
        lower(code),
        {
          attribution: source.attribution,
          series: source.seriesName,
          base: source.base,
          first: monthName(source.firstPeriod, "en"),
          through: monthName(source.lastPeriod, "en"),
          published: source.published,
          retrieved: source.retrieved,
          terms: source.licence.name,
        },
      ];
    }),
  );
}

const money = (currency: InflationCurrency): Intl.NumberFormatOptions => ({
  style: "currency",
  currency,
});
const change: Intl.NumberFormatOptions = {
  style: "unit",
  unit: "percent",
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
  signDisplay: "exceptZero",
};
const percent: Intl.NumberFormatOptions = {
  style: "unit",
  unit: "percent",
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
};

const figures = (path: string, currency: InflationCurrency) => [
  [`${path}.amount`, money(currency)],
  [`${path}.value`, money(currency)],
  [`${path}.change`, change],
  [`${path}.annual`, percent],
];

export const inflationExample: ToolExample = {
  compute: (inputs) => {
    const read = exampleReader(inputs, KEYS, "inflation calculator", "USD");
    const amount = read.number("amount");
    const from = read.text("from");
    const to = read.text("to");
    return {
      ...Object.fromEntries(
        INFLATION_CURRENCIES.map((code) => [lower(code), run(code, amount, from, to)]),
      ),
      back: run("USD", amount, to, from),
      from: monthName(from, "en"),
      to: monthName(to, "en"),
      data: sources(),
      euro: { dem: EURO_CONVERSION.dem, frf: EURO_CONVERSION.frf },
    };
  },
  formats: Object.fromEntries([
    ...INFLATION_CURRENCIES.flatMap((code) => figures(`result.${lower(code)}`, code)),
    ...figures("result.back", "USD"),
    ["result.euro.dem", rate],
    ["result.euro.frf", rate],
  ]),
};
