// What the profit margin and markup pages share: the fragment schema, the fields and the
// mapping from the fields to the pricing model (src/lib/finance/margin.ts) and its results. Each
// page passes its basis: margin (of the selling price) or markup (on the cost). The island is one
// small shell (PricingTool.svelte). No DOM, so it is tested in node.
import "../../i18n/margin";
import { type Locale, t, type UiKey } from "../../i18n";
import { CURRENCY_CODES, type CurrencyCode } from "../../lib/finance/currency";
import {
  amountRule,
  calculatePricing,
  PERCENT_RULES,
  type PricingBasis,
  type PricingInput,
  type PricingIssue,
  type PricingResult,
  SOLVE_FOR,
  type SolveFor,
  validatePricing,
} from "../../lib/finance/margin";
import type { NumberRule } from "../../lib/finance/rules";
import {
  defineUrlState,
  enumField,
  type Fields,
  numberField,
  type UrlStateCodec,
} from "../../lib/url-state";
import {
  type DraftValue,
  type IssueWording,
  issueText,
  type LoanToolDraft,
  required,
  type SummaryItem,
} from "../loan-calculator/loan-tool";

export type PricingDraft = LoanToolDraft;

// Not imported from the growth shell (growth-tool.ts): sharing that module with these pages
// splits the growth pages' chunk and adds about 240 B to each of them (measured).

/** Debounce between typing and new results, as on the other finance pages. */
export const DEBOUNCE_MS = 120;
/** Quiet time before the screen-reader status announces the headline figure. */
export const ANNOUNCE_MS = 1000;

/**
 * `calculatePricing` that keeps its last result: the shell evaluates again when only the
 * formatting changes (the browser locale after mount), and the model need not run twice.
 */
function lastResult<I, R>(calculate: (input: I) => R): (input: I) => R {
  let lastKey: string | undefined;
  let last: R | undefined;
  return (input) => {
    const key = JSON.stringify(input);
    if (key !== lastKey || last === undefined) {
      last = calculate(input);
      lastKey = key;
    }
    return last;
  };
}

/** One input, in display order. The currency selector is always added last by the shell. */
type PricingFieldSpec =
  | {
      readonly kind: "number";
      readonly key: "cost" | "price" | "percent";
      readonly label: UiKey;
      readonly hint: UiKey;
      readonly min: number;
      readonly max: number;
      /** Amounts take the decimal keypad; the percentage may be negative, so no inputmode. */
      readonly inputmode?: "decimal";
      /** Shown only while this holds; the field the mode works out is hidden. */
      readonly shown: (draft: PricingDraft) => boolean;
    }
  | {
      readonly kind: "radio";
      readonly key: "mode";
      readonly label: UiKey;
      readonly options: readonly { readonly value: SolveFor; readonly label: UiKey }[];
    };

/** Formatting for the results, in the island's locale and currency. */
export interface PricingFormats {
  /** In the currency, with its ISO 4217 minor unit. */
  readonly money: (value: number) => string;
  /** A value in percent units (40 means 40 %). */
  readonly percent: (value: number) => string;
  readonly number: (value: number) => string;
}

interface PricingContext {
  readonly currency: CurrencyCode;
  readonly locale: Locale;
  readonly format: PricingFormats;
}

type PricingOutcome =
  | { readonly ok: false; readonly errors: ReadonlyMap<string, string> }
  | {
      readonly ok: true;
      readonly items: readonly SummaryItem[];
      /** A sentence above the figures: a loss, or break-even. */
      readonly message?: string;
    };

export interface PricingToolConfig {
  readonly codec: UrlStateCodec<Fields>;
  readonly fields: readonly PricingFieldSpec[];
  /** Validates the draft and, when it is valid, computes the results. */
  readonly evaluate: (draft: PricingDraft, context: PricingContext) => PricingOutcome;
}

/** Each page's defaults (generic amounts, not tied to a country or product) and its strings. */
interface PageSpec {
  /** The mode the page opens in; listed first. */
  readonly solve: SolveFor;
  readonly cost: number;
  readonly price: number;
  readonly percent: number;
  readonly mode: UiKey;
  readonly percentLabel: UiKey;
  readonly percentHint: UiKey;
  readonly range: UiKey;
}

const PAGES: Readonly<Record<PricingBasis, PageSpec>> = {
  margin: {
    solve: "percent",
    cost: 60,
    price: 100,
    percent: 40,
    mode: "pm.mode.percent",
    percentLabel: "pm.percent",
    percentHint: "pm.percent.hint",
    range: "pm.error.range",
  },
  markup: {
    solve: "price",
    cost: 80,
    price: 100,
    percent: 25,
    mode: "mu.mode.percent",
    percentLabel: "mu.percent",
    percentHint: "mu.percent.hint",
    range: "mu.error.range",
  },
};

/** The largest amount, from the model's rule (the currency only changes its decimals). */
const MAX_AMOUNT = amountRule("USD").max;

/** Amounts take up to 3 decimals, the most any ISO 4217 minor unit has, so KWD links round-trip. */
const money = (value: number) =>
  numberField({ min: 0, max: MAX_AMOUNT, default: value, step: 0.001 });

/** Fragment fields of a page. */
export function pricingFields(basis: PricingBasis) {
  const page = PAGES[basis];
  const percent = PERCENT_RULES[basis];
  return {
    mode: enumField(SOLVE_FOR, page.solve),
    cost: money(page.cost),
    price: money(page.price),
    percent: numberField({
      min: percent.min,
      max: percent.max,
      default: page.percent,
      step: 0.001,
    }),
    // `auto`: the visitor's locale picks the currency.
    currency: enumField(["auto", ...CURRENCY_CODES], "auto"),
  };
}

/**
 * The UI strings of both pricing pages (ToolMeta.strings): ui.margin.en.json, plus the keys
 * the shell takes from the loan (`ln`) and growth (`gr`) namespaces, measured from its imports.
 */
export const PRICING_STRINGS = [
  "pr",
  "pm",
  "mu",
  "gr.error.whole",
  "ln.currency",
  "ln.results",
  "ln.invalid",
  "ln.announce",
  "ln.copyLink",
  "ln.linkCopied",
  "ln.copyFailed",
  "ln.reset",
  "ln.linkIssues",
  "ln.error",
] as const;

/** State field → fragment key, the same on both pages. */
export const STATE_KEYS = {
  mode: "w",
  cost: "k",
  price: "p",
  percent: "r",
  currency: "c",
} as const satisfies Record<keyof ReturnType<typeof pricingFields>, string>;

const mode = (draft: PricingDraft): SolveFor => {
  const value = draft["mode"];
  return typeof value === "string" && (SOLVE_FOR as readonly string[]).includes(value)
    ? (value as SolveFor)
    : "percent";
};

const MODE_LABELS: Readonly<Record<Exclude<SolveFor, "percent">, UiKey>> = {
  price: "pr.mode.price",
  cost: "pr.mode.cost",
};

function fieldSpecs(basis: PricingBasis): PricingFieldSpec[] {
  const page = PAGES[basis];
  const percent = PERCENT_RULES[basis];
  return [
    {
      kind: "radio",
      key: "mode",
      label: "pr.mode",
      // The page's own mode first, then the others in model order.
      options: [page.solve, ...SOLVE_FOR.filter((value) => value !== page.solve)].map((value) => ({
        value,
        label: value === "percent" ? page.mode : MODE_LABELS[value],
      })),
    },
    {
      kind: "number",
      key: "cost",
      label: "pr.cost",
      hint: "pr.cost.hint",
      min: 0,
      max: MAX_AMOUNT,
      inputmode: "decimal",
      shown: (draft) => mode(draft) !== "cost",
    },
    {
      kind: "number",
      key: "price",
      label: "pr.price",
      hint: "pr.price.hint",
      min: 0,
      max: MAX_AMOUNT,
      inputmode: "decimal",
      shown: (draft) => mode(draft) !== "price",
    },
    {
      kind: "number",
      key: "percent",
      label: page.percentLabel,
      hint: page.percentHint,
      min: percent.min,
      max: percent.max,
      shown: (draft) => mode(draft) !== "percent",
    },
  ];
}

/** The model's input from the fields: every field the mode uses is required. */
function toInput(basis: PricingBasis, draft: PricingDraft, currency: string): PricingInput {
  return {
    basis,
    solve: mode(draft),
    cost: required(draft["cost"]),
    price: required(draft["price"]),
    percent: required(draft["percent"]),
    currency,
  };
}

/** The inline error for an issue, in the page's wording. */
function errorText(
  basis: PricingBasis,
  issue: PricingIssue,
  input: PricingInput,
  locale: Locale,
  format: PricingFormats,
): string {
  if (issue.code === "zero") {
    if (input.solve !== "percent") return t("pr.error.zero", {}, locale);
    return t(issue.key === "price" ? "pr.error.zeroPrice" : "pr.error.zeroCost", {}, locale);
  }
  const amount = amountRule(input.currency);
  if (issue.key === "percent") {
    const rule: NumberRule = PERCENT_RULES[basis];
    if (issue.code === "total") {
      return t("pr.error.total", { max: format.number(amount.max) }, locale);
    }
    const wording: IssueWording = { range: PAGES[basis].range };
    return issueText(issue, rule, locale, format.number, wording);
  }
  // A currency without a minor unit (JPY) takes whole amounts only.
  const wording: IssueWording = amount.decimals === 0 ? { decimals: "gr.error.whole" } : {};
  return issueText(issue, amount, locale, format.number, wording);
}

const PRIMARY: Readonly<Record<SolveFor, (basis: PricingBasis) => keyof PricingResult>> = {
  percent: (basis) => basis,
  price: () => "price",
  cost: () => "cost",
};

/** Decimals a percentage is shown with: the input's 3 (PERCENT_RULES). */
const PERCENT_DECIMALS = 3;

/**
 * The value to print for a percentage at PERCENT_DECIMALS: the value itself, except where rounding
 * would print exactly ±100 for a value inside (−100, 100), such as a margin of 99.9999 %. That
 * one is cut toward zero (99.999 %), so a margin below 100 % or a markup above −100 % never reads
 * as ±100 %.
 */
export function shownPercent(value: number): number {
  const scale = 10 ** PERCENT_DECIMALS;
  // On the magnitude: Intl rounds half away from zero, Math.round(-x.5) toward +∞ (−99.9995).
  const inside = Math.abs(value) < 100;
  return inside && Math.round(Math.abs(value) * scale) >= 100 * scale
    ? Math.trunc(value * scale) / scale
    : value;
}

/** A percentage figure: "Not defined" where its base is 0. */
function percentItem(
  key: "margin" | "markup",
  value: number | null,
  note: string | undefined,
  locale: Locale,
  format: PricingFormats,
): SummaryItem {
  const label = t(key === "margin" ? "pr.result.margin" : "pr.result.markup", {}, locale);
  if (value === null) {
    return {
      key,
      label,
      value: t("pr.undefined", {}, locale),
      note: t(key === "margin" ? "pr.note.noMargin" : "pr.note.noMarkup", {}, locale),
    };
  }
  return { key, label, value: format.percent(shownPercent(value)), ...(note ? { note } : {}) };
}

function items(
  basis: PricingBasis,
  input: PricingInput,
  result: PricingResult,
  locale: Locale,
  format: PricingFormats,
): SummaryItem[] {
  const primaryKey = PRIMARY[input.solve](basis);
  const other = basis === "margin" ? "markup" : "margin";
  const list: SummaryItem[] = [];
  if (primaryKey === "price" || primaryKey === "cost") {
    list.push({
      key: primaryKey,
      label: t(primaryKey === "price" ? "pr.result.price" : "pr.result.cost", {}, locale),
      value: format.money(result[primaryKey]),
      primary: true,
    });
  }
  // The page's own percentage: the headline when it is worked out; after a solved amount, the
  // percentage the rounded amount gives, with a note when rounding moved it.
  const own = result[basis];
  const moved = input.solve !== "percent" && own !== null && Math.abs(own - input.percent) > 1e-9;
  const ownNote = moved
    ? t("pr.note.rounded", { percent: format.percent(shownPercent(input.percent)) }, locale)
    : undefined;
  const ownItem = percentItem(basis, own, ownNote, locale, format);
  if (input.solve === "percent") list.push({ ...ownItem, primary: true });
  list.push({
    key: "profit",
    label: t(result.profit < 0 ? "pr.loss" : "pr.profit", {}, locale),
    value: format.money(Math.abs(result.profit)),
  });
  if (input.solve !== "percent") list.push(ownItem);
  // The other percentage, with the one-line difference.
  const otherNote = t(other === "margin" ? "pr.note.margin" : "pr.note.markup", {}, locale);
  list.push(percentItem(other, result[other], otherNote, locale, format));
  return list;
}

/** The shell's config for a page. */
export function pricingConfig(basis: PricingBasis): PricingToolConfig {
  const codec = defineUrlState(pricingFields(basis), {
    stateKeys: STATE_KEYS,
    sensitiveKeys: [],
  });
  const calculateOnce = lastResult(calculatePricing);
  return {
    codec,
    fields: fieldSpecs(basis),
    evaluate(draft, { currency, locale, format }) {
      const input = toInput(basis, draft, currency);
      const issues = validatePricing(input);
      if (issues.length > 0) {
        return {
          ok: false,
          errors: new Map(
            issues.map((issue) => [issue.key, errorText(basis, issue, input, locale, format)]),
          ),
        };
      }
      const result = calculateOnce(input);
      const message =
        result.profit < 0
          ? t("pr.message.loss", {}, locale)
          : result.profit === 0
            ? t("pr.message.even", {}, locale)
            : undefined;
      return {
        ok: true,
        items: items(basis, input, result, locale, format),
        ...(message ? { message } : {}),
      };
    },
  };
}

/** A field's value as a number, or null while it is empty. */
export const numberValue = (value: DraftValue | undefined): number | null =>
  typeof value === "number" ? value : null;
