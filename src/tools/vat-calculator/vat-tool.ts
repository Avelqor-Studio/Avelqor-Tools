// The VAT calculator's state and results: the fragment schema, the country and
// rate lists, and the mapping from the fields to the model (src/lib/finance/vat.ts). No DOM, so it
// is tested in node. Rates come from the tax rates dataset: the page passes the
// default country's rows (island-data.ts), and the island loads the rest with loadTaxRates() after
// hydration. Only rows with `tax: "vat"` are offered: GST and sales tax have pages
// of their own.
import "../../i18n/vat";
import type { TaxRate, TaxRatesDataset } from "../../data/tax-rates/schema";
import { contentFormatters, type Locale, t, type UiKey } from "../../i18n";
import { type CurrencyCode, isCurrencyCode } from "../../lib/finance/currency";
import {
  amountRule,
  calculateVat,
  isVatMode,
  MAX_AMOUNT,
  RATE_RULE,
  rateIssue,
  rateText,
  VAT_MODES,
  type VatInput,
  type VatMode,
  validateVat,
} from "../../lib/finance/vat";
import {
  defineUrlState,
  enumField,
  formatNumber,
  numberField,
  stringField,
} from "../../lib/url-state";
import {
  type DraftValue,
  issueText,
  type LoanToolDraft,
  required,
  type SummaryItem,
} from "../loan-calculator/loan-tool";
import type { NextStep } from "../types";

export type VatDraft = LoanToolDraft;

/** Debounce between typing and new results, as on the other finance pages. */
export const DEBOUNCE_MS = 120;
/** Quiet time before the screen-reader status announces the headline figure. */
export const ANNOUNCE_MS = 1000;

/** The country value of the custom rate. */
export const CUSTOM = "custom";

/**
 * The defaults, which are the page's worked example (`example` in its en.md; a test checks): the
 * UK's standard rate. The rate itself is read from
 * the dataset, never written here.
 */
export const DEFAULTS = { mode: "add", amount: 100, country: "GB", rateType: "standard" } as const;

/**
 * The default country of a page locale, the one its worked example uses: the UAE on the Arabic
 * page, the UK elsewhere. The page passes that country's rows to the island, which takes its
 * default from them (vatCodec), so this map stays on the server.
 */
export const defaultCountry = (locale: Locale): string =>
  locale === "ar" ? "AE" : DEFAULTS.country;

/** A dataset row as the island needs it. */
export type VatRow = Pick<
  TaxRate,
  "country" | "taxName" | "currency" | "rateType" | "rate" | "label" | "source" | "checked"
> & {
  /** True when a second official source states the same rate (TEDB for EU rows). */
  readonly crossChecked: boolean;
};

interface VatSource {
  readonly authority: string;
  readonly title: string;
  readonly url: string;
}

/** The VAT rows of the dataset, or of one country of it, with their sources. */
export interface VatRates {
  readonly rows: readonly VatRow[];
  readonly sources: Readonly<Record<string, VatSource>>;
}

/** Translations of the dataset's English text, keyed by it (dataset-text.ts). */
export interface DatasetText {
  /** Tax names, rate labels and source authorities. */
  readonly names: Readonly<Record<string, string>>;
  /** Source page titles. */
  readonly titles: Readonly<Record<string, string>>;
}

/**
 * The national `vat` rows of the dataset (VAT only), optionally of one country. On a page in
 * another locale, `text` translates the dataset's English text; a text it lacks stays as written.
 */
export function vatRates(dataset: TaxRatesDataset, country?: string, text?: DatasetText): VatRates {
  const tr = (english: string) => text?.names[english] ?? english;
  const rows = dataset.rates
    .filter(
      (row) =>
        row.tax === "vat" &&
        row.level === "national" &&
        (country === undefined || row.country === country),
    )
    .map(
      (row): VatRow => ({
        country: row.country,
        taxName: tr(row.taxName),
        currency: row.currency,
        rateType: row.rateType,
        rate: row.rate,
        ...(row.label === undefined ? {} : { label: tr(row.label) }),
        source: row.source,
        checked: row.checked,
        crossChecked: row.crossCheck !== undefined,
      }),
    );
  const sources = Object.fromEntries(
    [...new Set(rows.map((row) => row.source))].map((id) => {
      const source = dataset.sources[id];
      if (!source) throw new Error(`The tax rates dataset has no source "${id}"`);
      return [
        id,
        {
          authority: tr(source.authority),
          title: text?.titles[source.title] ?? source.title,
          url: source.url,
        },
      ];
    }),
  );
  return { rows, sources };
}

// --- Fragment ------------------------------------------------------------------------------------

/** Fragment fields. Country and rate type are text: one the dataset lacks is kept and reported. */
export const FIELDS = {
  mode: enumField(VAT_MODES, DEFAULTS.mode),
  amount: numberField({ min: 0, max: MAX_AMOUNT, default: DEFAULTS.amount, step: 0.001 }),
  country: stringField({ maxLength: 6, default: DEFAULTS.country }),
  rateType: stringField({ maxLength: 16, default: DEFAULTS.rateType }),
  // Custom rate only: 4 decimals as the dataset's rates; 0 when unused.
  rate: numberField({ min: RATE_RULE.min, max: RATE_RULE.max, default: 0, step: 0.0001 }),
  // Custom rate only: the currency; empty when unused.
  currency: stringField({ maxLength: 3, default: "" }),
};

/** State field → fragment key. */
export const STATE_KEYS = {
  mode: "m",
  amount: "a",
  country: "k",
  rateType: "t",
  rate: "r",
  currency: "c",
} as const satisfies Record<keyof typeof FIELDS, string>;

/**
 * The codec of a page whose default country is `country`, so a link leaves out the page's own
 * default country.
 */
export const vatCodec = (country: string) =>
  defineUrlState(
    { ...FIELDS, country: stringField({ maxLength: 6, default: country }) },
    { stateKeys: STATE_KEYS, sensitiveKeys: [] },
  );

export type VatCodec = ReturnType<typeof vatCodec>;

/** The English page's codec, with the UK as its default country. */
export const codec = vatCodec(DEFAULTS.country);

const COUNTRY = /^[A-Z]{2}$/;
const RATE_TYPE = /^(standard|reduced-[1-9]|super-reduced|parking|zero)$/;

/**
 * A decoded fragment. A malformed country, rate type or currency is replaced with its default and
 * reported, like any unreadable value; a well-formed country or rate type that the dataset lacks is
 * kept, so the page can say so instead of showing another country's rate.
 */
export function decodeState(
  hash: string,
  use: VatCodec = codec,
): { state: VatDraft; replaced: boolean } {
  const { state, issues } = use.decode(hash);
  const draft: VatDraft = { ...state };
  let replaced = issues.length > 0;
  const country = text(draft["country"]);
  if (country !== CUSTOM && !COUNTRY.test(country)) {
    draft["country"] = use.defaults.country;
    replaced = true;
  }
  if (!RATE_TYPE.test(text(draft["rateType"]))) {
    draft["rateType"] = DEFAULTS.rateType;
    replaced = true;
  }
  const currency = text(draft["currency"]);
  if (currency !== "" && !isCurrencyCode(currency)) {
    draft["currency"] = "";
    replaced = true;
  }
  return { state: draft, replaced };
}

/**
 * The state written to the fragment, from a valid draft: the custom rate and its currency only with
 * the custom rate, so a country's link never carries a stale rate.
 */
export function shareState(draft: VatDraft): Record<string, unknown> {
  const custom = draft["country"] === CUSTOM;
  return {
    mode: isVatMode(draft["mode"]) ? draft["mode"] : DEFAULTS.mode,
    amount: typeof draft["amount"] === "number" ? draft["amount"] : 0,
    country: text(draft["country"]),
    rateType: custom ? DEFAULTS.rateType : text(draft["rateType"]),
    rate: custom && typeof draft["rate"] === "number" ? draft["rate"] : 0,
    currency: custom ? text(draft["currency"]) : "",
  };
}

const text = (value: DraftValue | undefined): string => (typeof value === "string" ? value : "");

export const modeOf = (draft: VatDraft): VatMode =>
  isVatMode(draft["mode"]) ? draft["mode"] : DEFAULTS.mode;

// --- Countries and rates -------------------------------------------------------------------------

export interface Choice {
  readonly value: string;
  readonly label: string;
  readonly disabled?: boolean;
}

const regionNames = new Map<string, Intl.DisplayNames>();

/** A country's English name ("United Kingdom"), or its code where Intl has none. */
export function countryName(code: string, locale: Locale): string {
  let names = regionNames.get(locale);
  if (!names) {
    names = new Intl.DisplayNames(locale, { type: "region", fallback: "code" });
    regionNames.set(locale, names);
  }
  try {
    return names.of(code) ?? code;
  } catch {
    return code;
  }
}

/**
 * The country choices: every country with VAT rows, by name, then the custom rate. A chosen
 * country the rows lack is listed too, so the field shows what the state holds; once the whole
 * dataset is loaded it is disabled (it can't be chosen again).
 */
export function countryChoices(
  rates: VatRates,
  chosen: string,
  loaded: boolean,
  locale: Locale,
): Choice[] {
  const codes = [...new Set(rates.rows.map((row) => row.country))];
  if (chosen !== CUSTOM && COUNTRY.test(chosen) && !codes.includes(chosen)) codes.push(chosen);
  const collator = new Intl.Collator(locale);
  const choices = codes
    .map((code) => ({
      value: code,
      label: countryName(code, locale),
      ...(loaded && !rates.rows.some((row) => row.country === code) ? { disabled: true } : {}),
    }))
    .sort((a, b) => collator.compare(a.label, b.label));
  return [...choices, { value: CUSTOM, label: t("vt.country.custom", {}, locale) }];
}

const TYPE_ORDER = (rateType: string): number =>
  rateType === "standard"
    ? 0
    : rateType.startsWith("reduced-")
      ? Number(rateType.slice(8))
      : rateType === "super-reduced"
        ? 20
        : rateType === "parking"
          ? 30
          : 40;

/** "Standard rate", "Reduced rate", …: the kind of a rate type, without its number. */
export function typeName(rateType: string, locale: Locale): string {
  const kind = rateType.startsWith("reduced-") ? "reduced" : rateType;
  return t(`vt.type.${kind}` as UiKey, {}, locale);
}

/** The rows of a country, standard first, then reduced from the lowest, super-reduced, parking, zero. */
export const countryRows = (rates: VatRates, country: string): VatRow[] =>
  rates.rows
    .filter((row) => row.country === country)
    .sort((a, b) => TYPE_ORDER(a.rateType) - TYPE_ORDER(b.rateType));

/** The rate choices of a country ("Reduced rate: 5%"); a chosen type it lacks is listed, disabled. */
export function rateChoices(
  rows: readonly VatRow[],
  chosen: string,
  percent: (rate: string) => string,
  loaded: boolean,
  locale: Locale,
): Choice[] {
  const choices: Choice[] = rows.map((row) => ({
    value: row.rateType,
    label: t(
      "vt.typeRate",
      { type: typeName(row.rateType, locale), rate: percent(row.rate) },
      locale,
    ),
  }));
  if (!rows.some((row) => row.rateType === chosen))
    choices.push({
      value: chosen,
      label: typeName(chosen, locale),
      ...(loaded || rows.length > 0 ? { disabled: true } : {}),
    });
  return choices;
}

/** The selected row, if the rates at hand have it. */
export const selectedRow = (rates: VatRates, draft: VatDraft): VatRow | undefined =>
  rates.rows.find((row) => row.country === draft["country"] && row.rateType === draft["rateType"]);

/**
 * "VAT" in the page's language (`vt.tax`) for a value added tax or a custom rate, else the tax's
 * name without its note: "Consumption tax".
 */
function taxShort(taxName: string | undefined, locale: Locale): string {
  if (taxName === undefined || taxName === "Value added tax") return t("vt.tax", {}, locale);
  return taxName.replace(/\s*\(.*\)$/, "");
}

/** The tax's short name inside a sentence: "VAT", "consumption tax". */
export const taxInline = (taxName: string | undefined, locale: Locale): string => {
  const short = taxShort(taxName, locale);
  return taxName === undefined || taxName === "Value added tax"
    ? short
    : short.charAt(0).toLowerCase() + short.slice(1);
};

// --- Results -------------------------------------------------------------------------------------

/** Formatting for the results, in the island's locale and the result's currency. */
export interface VatFormats {
  readonly money: (value: number, currency: string) => string;
  /** A rate as a percent with as many decimals as it has (up to 4): "20%", "9.975%". */
  readonly percent: (rate: string) => string;
  readonly number: (value: number) => string;
}

export interface VatContext {
  readonly locale: Locale;
  readonly format: VatFormats;
  /** The dataset's VAT rows once loaded, else the page's default-country rows. */
  readonly rates: VatRates;
  readonly loaded: boolean;
  /** The currency a custom rate starts from: the default country's. */
  readonly fallbackCurrency: CurrencyCode;
}

export type VatOutcome =
  | { readonly kind: "invalid"; readonly errors: ReadonlyMap<string, string> }
  /** A country's rates have not loaded yet (or failed to). */
  | { readonly kind: "pending" }
  | {
      readonly kind: "ok";
      /** The sentence above the figures. */
      readonly message: string;
      readonly items: readonly SummaryItem[];
      readonly currency: CurrencyCode;
      readonly net: number;
    };

/** The currency of a custom rate: the one chosen, else the default country's. */
export const customCurrency = (draft: VatDraft, fallback: CurrencyCode): CurrencyCode => {
  const code = text(draft["currency"]);
  return isCurrencyCode(code) ? code : fallback;
};

/** Validates the draft and, when it is valid and its rate is at hand, the results. */
export function evaluate(draft: VatDraft, context: VatContext): VatOutcome {
  const { locale, format, rates, loaded } = context;
  const mode = modeOf(draft);
  const country = text(draft["country"]);
  const errors = new Map<string, string>();
  let rate: string | undefined;
  let currency: CurrencyCode;
  let taxName: string | undefined;

  if (country === CUSTOM) {
    currency = customCurrency(draft, context.fallbackCurrency);
    const value = required(draft["rate"]);
    const issue = rateIssue(value);
    if (issue) {
      errors.set(
        "rate",
        issueText({ key: "rate", code: issue }, RATE_RULE, locale, format.number, {
          range: "vt.error.rate",
        }),
      );
    } else rate = rateText(value);
  } else {
    const row = selectedRow(rates, draft);
    if (!row) {
      const known = rates.rows.some((other) => other.country === country);
      if (!loaded && !known) return { kind: "pending" };
      const name = countryName(country, locale);
      if (!known) errors.set("country", t("vt.error.country", { country: name }, locale));
      else errors.set("rateType", t("vt.error.rateType", { country: name }, locale));
      return { kind: "invalid", errors };
    }
    rate = row.rate;
    currency = row.currency as CurrencyCode;
    taxName = row.taxName;
  }

  const input: VatInput = { mode, amount: required(draft["amount"]), rate: rate ?? "0", currency };
  for (const issue of validateVat(input)) {
    if (issue.key !== "amount") continue;
    errors.set(
      "amount",
      issueText(issue, amountRule(currency), locale, format.number, { range: "vt.error.amount" }),
    );
  }
  if (errors.size > 0 || rate === undefined) return { kind: "invalid", errors };

  const result = calculateVat({ ...input, rate });
  const money = (value: number) => format.money(value, currency);
  const tax = taxInline(taxName, locale);
  const shownRate = format.percent(rate);
  const items: SummaryItem[] = [
    {
      key: "net",
      label: t("vt.result.net", { tax }, locale),
      value: money(result.net),
      ...(mode === "remove" ? { primary: true } : {}),
    },
    {
      key: "vat",
      label: t("vt.result.vat", { tax: taxShort(taxName, locale), rate: shownRate }, locale),
      value: money(result.vat),
    },
    {
      key: "gross",
      label: t("vt.result.gross", { tax }, locale),
      value: money(result.gross),
      ...(mode === "add" ? { primary: true } : {}),
    },
  ];
  const values = {
    net: money(result.net),
    gross: money(result.gross),
    rate: shownRate,
    tax,
  };
  return {
    kind: "ok",
    message: t(mode === "add" ? "vt.message.add" : "vt.message.remove", values, locale),
    items,
    currency,
    net: result.net,
  };
}

/** "November 30, 2026" for "2026-11-30", in the page locale. */
export function checkedDate(date: string, locale: Locale): string {
  return contentFormatters(locale)
    .date({ dateStyle: "long", timeZone: "UTC" })
    .format(new Date(`${date}T00:00:00Z`));
}

// --- Next step -----------------------------------------------------------------------------------

/**
 * The profit margin calculator's fragment from the published state: the net amount as its price
 * (`p`) and the currency (`c`), its own keys (src/tools/profit-margin-calculator/pricing-tool.ts).
 */
export function marginParams(state: Readonly<Record<string, unknown>>): Record<string, string> {
  const { net, currency } = state;
  if (typeof net !== "number" || !Number.isFinite(net) || typeof currency !== "string") return {};
  return { p: formatNumber(net, 0.001), c: currency };
}

/** The next step: margin is worked out on the price before VAT. */
export const NEXT_STEP: NextStep = { to: "profit-margin-calculator", map: marginParams };
