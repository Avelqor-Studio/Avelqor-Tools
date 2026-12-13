import {
  type Direction,
  type I18nConfig,
  i18nConfig,
  isIndexableLocale,
  isIndexablePath,
  type Locale,
  NOINDEX_PAGES,
} from "./config";
import ageEn from "./ui.age.en.json";
import averageEn from "./ui.average.en.json";
import barcodeEn from "./ui.barcode.en.json";
import breakEvenEn from "./ui.breakeven.en.json";
import daysBetweenEn from "./ui.daysbetween.en.json";
import daysFromTodayEn from "./ui.daysfromtoday.en.json";
import deferredEn from "./ui.deferred.en.json";
import dividendEn from "./ui.dividend.en.json";
import en from "./ui.en.json";
import gpaEn from "./ui.gpa.en.json";
import gradeEn from "./ui.grade.en.json";
import inflationEn from "./ui.inflation.en.json";
import marginEn from "./ui.margin.en.json";
import numberWordsEn from "./ui.numberwords.en.json";
import overtimeEn from "./ui.overtime.en.json";
import roiEn from "./ui.roi.en.json";
import serverEn from "./ui.server.en.json";
import takeHomeEn from "./ui.takehome.en.json";
import takeHomeAuEn from "./ui.takehome-au.en.json";
import textCompareEn from "./ui.textcompare.en.json";
import timeCardEn from "./ui.timecard.en.json";
import vatEn from "./ui.vat.en.json";
import wordCounterEn from "./ui.wordcounter.en.json";

export type { Direction, I18nConfig, Locale };
export { i18nConfig, isIndexableLocale, isIndexablePath, NOINDEX_PAGES };

/** `dir` of a locale's pages, written into the server HTML. */
export function textDirection(locale: Locale, config = i18nConfig): Direction {
  return config.rtl.includes(locale) ? "rtl" : "ltr";
}

// --- UI strings -------------------------------------------------------------

/**
 * Strings shown only by code that loads after hydration (ui.deferred.en.json): they stay out of
 * the shared chunk every island page loads, and are registered by `./deferred` when that code
 * arrives. Typed and checked like the others (missingUiKeys covers them).
 */
type DeferredUiKey = keyof typeof deferredEn;
/**
 * Strings only the server renders (ui.server.en.json: the header, footer, Home, directory, blog,
 * search dialog, install and share markup, …), so no client chunk carries them. They join
 * the English dictionary where `import.meta.env.SSR` is true; a client build replaces it with
 * `false`, so the import is dropped there. `server-keys.test.ts` checks that no client module asks
 * for one, and `pnpm check:js-budget` (scripts/js-budget.test.ts) that none reaches `dist/_astro/`.
 */
type ServerUiKey = keyof typeof serverEn;
/**
 * The profit margin and markup pages' strings (ui.margin.en.json), registered by
 * `./margin` when their shell loads: tool-only, so no other page carries them.
 */
type MarginUiKey = keyof typeof marginEn;
/** The inflation calculator's strings (ui.inflation.en.json), registered by `./inflation`. */
type InflationUiKey = keyof typeof inflationEn;
/** The break-even and ROI calculators' strings, registered by `./break-even`, `./roi`. */
type CalculatorUiKey = keyof typeof breakEvenEn | keyof typeof roiEn;
/** The VAT calculator's strings (ui.vat.en.json), registered by `./vat`. */
type VatUiKey = keyof typeof vatEn;
/** The dividend calculator's strings (ui.dividend.en.json), registered by `./dividend`. */
type DividendUiKey = keyof typeof dividendEn;
/** The barcode generator's strings (ui.barcode.en.json), registered by `./barcode`. */
type BarcodeUiKey = keyof typeof barcodeEn;
/** The age calculator's strings (ui.age.en.json), registered by `./age`. */
type AgeUiKey = keyof typeof ageEn;
/** The days between dates calculator's strings (ui.daysbetween.en.json), registered by `./days-between`. */
type DaysBetweenUiKey = keyof typeof daysBetweenEn;
/** The days from today calculator's strings (ui.daysfromtoday.en.json), registered by `./days-from-today`. */
type DaysFromTodayUiKey = keyof typeof daysFromTodayEn;
/** The word counter's strings (ui.wordcounter.en.json), registered by `./word-counter`. */
type WordCounterUiKey = keyof typeof wordCounterEn;
/** Text compare's strings (ui.textcompare.en.json), registered by `./text-compare`. */
type TextCompareUiKey = keyof typeof textCompareEn;
/** The number to words page's strings (ui.numberwords.en.json), registered by `./number-to-words`. */
type NumberWordsUiKey = keyof typeof numberWordsEn;
/** The grade calculator's strings (ui.grade.en.json), registered by `./grade-calculator`. */
type GradeUiKey = keyof typeof gradeEn;
/** The GPA calculator's strings (ui.gpa.en.json), registered by `./gpa-calculator`. */
type GpaUiKey = keyof typeof gpaEn;
/** The average calculator's strings (ui.average.en.json), registered by `./average-calculator`. */
type AverageUiKey = keyof typeof averageEn;
/** The time card calculator's strings (ui.timecard.en.json), registered by `./timecard`. */
type TimeCardUiKey = keyof typeof timeCardEn;
/** The overtime calculator's strings (ui.overtime.en.json), registered by `./overtime`. */
type OvertimeUiKey = keyof typeof overtimeEn;
/** The UK take-home pay calculator's strings (ui.takehome.en.json), registered by `./take-home`. */
type TakeHomeUiKey = keyof typeof takeHomeEn;
/** The Australian one's own strings (ui.takehome-au.en.json), registered by `./take-home-au`. */
type TakeHomeAuUiKey = keyof typeof takeHomeAuEn;
export type UiKey =
  | keyof typeof en
  | DeferredUiKey
  | ServerUiKey
  | MarginUiKey
  | InflationUiKey
  | CalculatorUiKey
  | VatUiKey
  | TimeCardUiKey
  | OvertimeUiKey
  | DividendUiKey
  | BarcodeUiKey
  | AgeUiKey
  | DaysBetweenUiKey
  | DaysFromTodayUiKey
  | WordCounterUiKey
  | TextCompareUiKey
  | NumberWordsUiKey
  | GradeUiKey
  | GpaUiKey
  | AverageUiKey
  | TakeHomeUiKey
  | TakeHomeAuUiKey;
type Dictionary = Readonly<Record<UiKey, string>>;

/** Some UI strings of one locale, by key: an island's `strings` prop (`localeStrings`). */
export type UiStrings = Partial<Dictionary>;

// English is complete; other locales may lag and fall back to English per key.
export type Dictionaries = {
  readonly en: Readonly<Record<keyof typeof en, string>> & Partial<Dictionary>;
} & Readonly<Partial<Record<Exclude<Locale, "en">, Partial<Dictionary>>>>;

/**
 * The reviewed Arabic strings: one `ui.<part>.ar.json` beside each `ui.<part>.en.json`
 * (`ui.ar.json`, `ui.server.ar.json`, `ui.deferred.ar.json`, `ui.margin.ar.json`, …), each holding
 * only keys of its English twin (index.test.ts). A file is added once its strings are reviewed.
 * Only the server reads them, so no client chunk carries them: an Arabic island gets its own strings as a prop and registers them (`localeStrings`).
 */
const arFiles = import.meta.glob<Partial<Dictionary>>("./ui*.ar.json", {
  eager: true,
  import: "default",
});

/**
 * Strings whose `{params}` stay bare in a right-to-left locale: machine-readable output (the loan and
 * compound interest schedules' CSV headers), never read as a sentence.
 */
const BARE_PARAMS: readonly string[] = ["ln.schedule.csvAmount", "ci.schedule.csvAmount"];

/**
 * A right-to-left locale's reviewed strings with every `{param}` isolated (FSI…PDI), so a
 * number, date, amount or Latin name filled into a sentence keeps its own direction: the code, not the
 * translation, isolates a placeholder.
 * Server only, like the dictionaries: an island gets these same strings as props,
 * so no client chunk carries the rule. It runs as this module loads, before isolate()'s
 * constants below exist, so it writes FSI and PDI itself.
 */
function isolatedParams(strings: Partial<Dictionary>): Partial<Dictionary> {
  return Object.fromEntries(
    Object.entries(strings).map(([key, value]) => [
      key,
      BARE_PARAMS.includes(key) ? value : value.replace(/\{\w+\}/g, "⁨$&⁩"),
    ]),
  );
}

const UI: Dictionaries = import.meta.env.SSR
  ? {
      en: { ...en, ...serverEn },
      ar: isolatedParams(Object.assign({}, ...Object.values(arFiles))),
    }
  : { en };

type Params = Readonly<Record<string, string | number>>;

// Dev fixtures only: unreviewed sample strings for a locale with no reviewed dictionary, so
// a labelled fixture page can be compared with the design reference in that locale. They are
// looked up after the reviewed dictionary and never count as reviewed: missingUiKeys() and
// assertReviewedUi() read only UI, so they can never publish a page.
const sampleStrings: { [L in Locale]?: Partial<Dictionary> } = {};

/**
 * Registers unreviewed sample strings for `locale` on the dev server. Throws in a production
 * build, so sample copy can never reach dist/.
 */
export function useSampleStrings(locale: Exclude<Locale, "en">, strings: Partial<Dictionary>) {
  if (!import.meta.env.DEV) throw new Error("Sample UI strings exist only on the dev server");
  sampleStrings[locale] = strings;
}

const deferredStrings: { [L in Locale]?: Partial<Dictionary> } = {};

/**
 * Registers the deferred strings of `locale`; called by `./deferred` when its chunk loads, and by
 * an island in another locale with the strings its page passed it (`localeStrings`).
 */
export function addDeferredUi(locale: Locale, strings: UiStrings): void {
  deferredStrings[locale] = { ...deferredStrings[locale], ...strings };
}

function template(key: UiKey, locale: Locale, dictionaries: Dictionaries): string {
  const sample = dictionaries === UI ? sampleStrings[locale]?.[key] : undefined;
  // The locale's own strings, registered ones included, come before any English fallback.
  const found =
    dictionaries[locale]?.[key] ??
    deferredStrings[locale]?.[key] ??
    sample ??
    dictionaries.en[key] ??
    deferredStrings.en?.[key];
  // A deferred string asked for before its chunk registered it shows its key: a visible mistake
  // that a test catches (index.test.ts), never an exception that stops the island.
  return found ?? key;
}

/** UI string for `key` in `locale`, with `{name}` placeholders filled from `params`. */
export function t(
  key: UiKey,
  params: Params = {},
  locale: Locale = i18nConfig.defaultLocale,
  dictionaries: Dictionaries = UI,
): string {
  return template(key, locale, dictionaries).replace(/\{(\w+)\}/g, (_, name: string) => {
    const value = params[name];
    if (value === undefined) throw new Error(`t("${key}"): missing param "${name}"`);
    return String(value);
  });
}

/** A piece of a UI string: literal text, or the name of one of its `{name}` placeholders. */
export type Part = { readonly text: string } | { readonly param: string };

/**
 * UI string for `key` in `locale`, split around its placeholders, so a component can render a
 * param as markup (a link, a `<time>`) while the translation keeps its own word order.
 */
export function tParts(
  key: UiKey,
  locale: Locale = i18nConfig.defaultLocale,
  dictionaries: Dictionaries = UI,
): Part[] {
  return template(key, locale, dictionaries)
    .split(/\{(\w+)\}/)
    .flatMap((piece, index): Part[] => {
      if (index % 2 === 1) return [{ param: piece }];
      return piece === "" ? [] : [{ text: piece }];
    });
}

/**
 * Whether a tool's string scope (`ToolMeta.strings`) covers `key`. An entry is a namespace
 * (`ci`: every `ci.*` key) or a key prefix (`ln.currency`: that key and every `ln.currency.*`).
 */
export function inStringScope(key: string, entries: readonly string[]): boolean {
  return entries.some((entry) => key === entry || key.startsWith(`${entry}.`));
}

/**
 * What a locale publishes, for the scoped UI gate. A key that no registered tool's scope
 * covers is chrome (header, footer, breadcrumbs, next step, privacy and notice lines, Home, …):
 * every page in the locale needs it. A key that some tool's scope covers is needed only once a
 * tool with that scope is published there.
 */
export interface UiScope {
  /** The `strings` entries of the tools published in the locale. */
  readonly published: readonly string[];
  /** The `strings` entries of every registered tool, published or not. */
  readonly claimed: readonly string[];
}

/** Every key of every English dictionary. */
function uiKeys(dictionaries: Dictionaries): UiKey[] {
  const keys = [
    ...Object.keys(dictionaries.en),
    ...Object.keys(deferredEn),
    ...Object.keys(serverEn),
    ...Object.keys(marginEn),
    ...Object.keys(inflationEn),
    ...Object.keys(breakEvenEn),
    ...Object.keys(roiEn),
    ...Object.keys(vatEn),
    ...Object.keys(timeCardEn),
    ...Object.keys(overtimeEn),
    ...Object.keys(dividendEn),
    ...Object.keys(barcodeEn),
    ...Object.keys(ageEn),
    ...Object.keys(daysBetweenEn),
    ...Object.keys(daysFromTodayEn),
    ...Object.keys(wordCounterEn),
    ...Object.keys(textCompareEn),
    ...Object.keys(numberWordsEn),
    ...Object.keys(gradeEn),
    ...Object.keys(gpaEn),
    ...Object.keys(averageEn),
    ...Object.keys(takeHomeEn),
    ...Object.keys(takeHomeAuEn),
  ] as UiKey[];
  return [...new Set(keys)];
}

/**
 * UI keys with no reviewed string in `locale` (none for the default locale): every key, or with a
 * `scope` only the chrome and the published tools' keys. A page in another locale is published
 * only once this is empty, so it never mixes in English UI strings.
 */
export function missingUiKeys(
  locale: Locale,
  dictionaries: Dictionaries = UI,
  scope?: UiScope,
): UiKey[] {
  if (locale === "en") return [];
  const strings = dictionaries[locale] ?? {};
  return uiKeys(dictionaries).filter(
    (key) =>
      strings[key] === undefined &&
      (!scope || inStringScope(key, scope.published) || !inStringScope(key, scope.claimed)),
  );
}

/**
 * Fails the build when `pageCount` pages would be published in `locale` while UI strings they
 * render have no reviewed translation: with a `scope`, the chrome and the published
 * tools' strings; without one, every string. Building no page there is always allowed.
 */
export function assertReviewedUi(
  locale: Locale,
  pageCount: number,
  dictionaries: Dictionaries = UI,
  scope?: UiScope,
): void {
  if (pageCount === 0) return;
  const missing = missingUiKeys(locale, dictionaries, scope);
  if (missing.length > 0)
    throw new Error(
      `${pageCount} page(s) have reviewed "${locale}" content, but ${missing.length} UI strings have no reviewed "${locale}" translation (first: "${missing[0]}")`,
    );
}

/**
 * The strings in `locale` of the keys a tool's scope covers, for its island's `strings` prop
 *. The server renders them from the reviewed dictionary, and the island registers
 * the same strings before its first render in the browser: it hydrates in its page's language,
 * with no English fallback and no locale dictionary in any client chunk. Server only. A dev
 * fixture's sample strings count here as they do on its page; they exist only on the dev server.
 */
export function localeStrings(
  locale: Locale,
  entries: readonly string[],
  dictionaries: Dictionaries = UI,
): UiStrings {
  const strings: UiStrings = {
    ...(dictionaries === UI ? sampleStrings[locale] : undefined),
    ...dictionaries[locale],
  };
  return Object.fromEntries(
    uiKeys(dictionaries).flatMap((key) => {
      const value = strings[key];
      return value !== undefined && inStringScope(key, entries) ? [[key, value]] : [];
    }),
  );
}

// --- Paths and hreflang -----------------------------------------------------

/**
 * Slug per locale for one page (a tool's or hub's `slugs`, `""` for a locale home).
 * A locale is listed only once its translation is human-reviewed, so presence
 * here means "reviewed content exists".
 */
export type Slugs = Readonly<Partial<Record<Locale, string>>>;

const SLUG = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

function localeRoot(locale: Locale, config: I18nConfig): string {
  return locale === config.defaultLocale ? "/" : `/${locale}/`;
}

/**
 * Locales a page gets hreflang for: enabled, published there and indexable, as a locale and as a
 * path.
 */
function hreflangLocales(paths: PagePaths, config: I18nConfig, pages: readonly string[]): Locale[] {
  return config.enabled.filter((locale) => {
    const path = paths[locale];
    return path !== undefined && isIndexableLocale(locale, config) && isIndexablePath(path, pages);
  });
}

/**
 * Locale homes with reviewed content, in the shape of a page's `slugs`. A locale's home
 * is listed here once its reviewed home page exists; until then nothing links to it. The Arabic
 * home builds from the reviewed chrome strings.
 */
export const localeHomes: Slugs = { en: "", ar: "" };

/**
 * Root-relative path of a page in `locale`: `/`, `/<slug>/`, `/ar/`, `/ar/<slug>/`.
 * Every locale uses the default locale's slug: a different slug throws.
 */
export function localizedPath(slugs: Slugs, locale: Locale, config = i18nConfig): string {
  if (!config.enabled.includes(locale)) throw new Error(`Locale "${locale}" is not enabled`);
  const slug = slugs[locale];
  if (slug === undefined) throw new Error(`No "${locale}" slug for this page`);
  if (slug !== "" && !SLUG.test(slug))
    throw new Error(`Slug "${slug}" is not lowercase kebab-case`);
  const base = slugs[config.defaultLocale];
  if (base !== undefined && slug !== base)
    throw new Error(
      `Slug "${slug}" in "${locale}" differs from the "${config.defaultLocale}" slug "${base}"`,
    );
  const root = localeRoot(locale, config);
  return slug === "" ? root : `${root}${slug}/`;
}

export interface Alternate {
  readonly hreflang: Locale | "x-default";
  readonly href: string;
}

/**
 * hreflang links for a page: every enabled locale with reviewed content, the page's
 * own locale included, plus `x-default` → the default locale. Empty when the page exists in
 * only one locale, since a lone self-reference adds nothing. A `noindex` locale or a page in
 * `pages` (`NOINDEX_PAGES` by default) counts as absent, on its own pages and on the other locales' pages
 * alike.
 */
export function alternates(
  slugs: Slugs,
  site: URL | string,
  config = i18nConfig,
  pages: readonly string[] = NOINDEX_PAGES,
): Alternate[] {
  const locales = hreflangLocales(pagePaths(slugs, config), config, pages);
  if (locales.length < 2) return [];
  const href = (locale: Locale) => new URL(localizedPath(slugs, locale, config), site).href;
  return [
    ...locales.map((locale) => ({ hreflang: locale, href: href(locale) })),
    { hreflang: "x-default", href: href(config.defaultLocale) },
  ];
}

/**
 * hreflang links from a page's published paths (`PagePaths`, src/lib/site/alternates.ts),
 * which also cover nested pages such as articles: every enabled locale the page is published in,
 * plus `x-default` → the default locale's path. Empty when the page exists in one locale only, or
 * when it has no default-locale version for `x-default` to point to. A `noindex` locale or a page
 * in `pages` (`NOINDEX_PAGES` by default) counts as absent.
 */
export function alternatesForPaths(
  paths: PagePaths,
  site: URL | string,
  config = i18nConfig,
  pages: readonly string[] = NOINDEX_PAGES,
): Alternate[] {
  const locales = hreflangLocales(paths, config, pages);
  const fallback = paths[config.defaultLocale];
  if (locales.length < 2 || fallback === undefined) return [];
  return [
    ...locales.map((locale) => ({
      hreflang: locale,
      href: new URL(paths[locale] as string, site).href,
    })),
    { hreflang: "x-default", href: new URL(fallback, site).href },
  ];
}

export interface LanguageLink {
  readonly locale: Locale;
  readonly href: string;
  readonly translated: boolean;
}

/**
 * Root-relative paths of one page per locale where it is published with reviewed content. Pages
 * on the flat namespace get theirs from `pagePaths(slugs)`; nested pages (an article,
 * `/blog/<id>/` and `/ar/blog/<id>/`) build theirs from the same locale roots.
 */
export type PagePaths = Readonly<Partial<Record<Locale, string>>>;

/** The paths of a flat-namespace page from its slugs (the same slug in every locale, checked by `localizedPath`). */
export function pagePaths(slugs: Slugs, config = i18nConfig): PagePaths {
  return Object.fromEntries(
    config.enabled
      .filter((locale) => slugs[locale] !== undefined)
      .map((locale) => [locale, localizedPath(slugs, locale, config)]),
  );
}

/**
 * Language switcher targets from a page's published paths: the same page where it is
 * published in that locale, else the locale home. A locale with neither (no published page, no
 * reviewed home in `homes`) gets no link. Paths must be root-relative under the locale's root.
 */
export function languageLinksForPaths(
  paths: PagePaths,
  config = i18nConfig,
  homes: Slugs = localeHomes,
): LanguageLink[] {
  return config.enabled.flatMap((locale): LanguageLink[] => {
    const path = paths[locale];
    if (path !== undefined) {
      const root = localeRoot(locale, config);
      const inOtherLocale = config.enabled.some(
        (other) =>
          other !== locale && other !== config.defaultLocale && path.startsWith(`/${other}/`),
      );
      if (!path.startsWith(root) || !path.endsWith("/") || inOtherLocale)
        throw new Error(`Path "${path}" is not a page path in "${locale}"`);
      return [{ locale, href: path, translated: true }];
    }
    if (homes[locale] !== undefined)
      return [{ locale, href: localizedPath(homes, locale, config), translated: false }];
    return [];
  });
}

/**
 * Language switcher targets: the same page where translated, else the locale home. A
 * locale with neither (no reviewed page, no reviewed home in `homes`) gets no link.
 */
export function languageLinks(
  slugs: Slugs,
  config = i18nConfig,
  homes: Slugs = localeHomes,
): LanguageLink[] {
  return languageLinksForPaths(pagePaths(slugs, config), config, homes);
}

// --- Bidi isolation ---------------------------------------------------------

/** FIRST STRONG ISOLATE and POP DIRECTIONAL ISOLATE (Unicode Bidirectional Algorithm). */
const FSI = "\u2068";
const PDI = "\u2069";

/**
 * `text` isolated from the surrounding text direction, for plain-text places that
 * can't hold markup (`<title>`, attributes, `aria-label`). In HTML, wrap it in `<bdi>` instead.
 * Use it for numbers, dates, ranges such as "5–10%", and Latin-script names such as the
 * author's inside right-to-left text. The text itself is never changed.
 */
export function isolate(text: string): string {
  return `${FSI}${text}${PDI}`;
}

// --- Intl formatters --------------------------------------------------------

/** Western digits in every locale, whatever the locale's default numbering system. */
const LATN = { numberingSystem: "latn" } as const;

/** LEFT-TO-RIGHT ISOLATE (Unicode Bidirectional Algorithm); closed by PDI. */
const LRI = "⁦";

/**
 * A currency symbol made of Latin letters and a sign or period: "US$", "CA$", "R$", "JP¥", "UK£"
 * in Arabic. A symbol of letters only ("CHF"), of letters and a space ("F CFA") or of a sign
 * only ("€") needs no isolation.
 */
const SPLIT_SYMBOL = /\p{Script=Latin}.*[^\p{L}\s]|[^\p{L}\s].*\p{Script=Latin}/su;

/**
 * `format` with the currency symbol isolated left to right when it would split. In
 * right-to-left text the symbol's sign is a neutral character that takes the paragraph's
 * direction, so "US$" shows as "$US" and "R$" as "$R". Arabic-script symbols («ر.س.») and every
 * other part are left as Intl writes them. Bound like Intl's own `format`, so it can be passed on.
 */
function isolatedSymbols(format: Intl.NumberFormat): Intl.NumberFormat {
  return Object.defineProperty(format, "format", {
    value: (value: number | bigint) =>
      format
        .formatToParts(value)
        .map((part) =>
          part.type === "currency" && SPLIT_SYMBOL.test(part.value)
            ? `${LRI}${part.value}${PDI}`
            : part.value,
        )
        .join(""),
  });
}

function formatters(locale: string) {
  // Only a right-to-left language needs it; elsewhere every format stays exactly as Intl writes it.
  const rtl = (i18nConfig.rtl as readonly string[]).includes(locale.split("-")[0] ?? "");
  const numbers = (options: Intl.NumberFormatOptions) => {
    const format = new Intl.NumberFormat(locale, { ...options, ...LATN });
    return rtl ? isolatedSymbols(format) : format;
  };
  return {
    locale,
    number: (options?: Intl.NumberFormatOptions) => numbers({ ...options }),
    currency: (currency = "USD", options?: Intl.NumberFormatOptions) =>
      numbers({ ...options, style: "currency", currency }),
    date: (options?: Intl.DateTimeFormatOptions) =>
      new Intl.DateTimeFormat(locale, { ...options, ...LATN }),
  };
}

/**
 * The locale for `Intl.ListFormat`. English copy is US English but writes lists without a serial
 * comma ("16, 32 and 48", "PNG, JPG or WebP"), as all hand-written copy does; en-GB's list
 * patterns are exactly that. Other locales keep their own.
 */
export function listLocale(locale: Locale): string {
  return locale === "en" ? "en-GB" : locale;
}

/** Formatters for page copy and content examples, in the page locale. Safe on the server. */
export function contentFormatters(pageLocale: Locale) {
  return formatters(pageLocale);
}

const FALLBACK_BROWSER_LOCALE = "en-US";

/**
 * The visitor's preferred formatting locale, from `navigator.languages`.
 *
 * Client-only: call it inside an island after mount, never during server rendering or
 * the initial render. Server-rendered HTML always uses `contentFormatters(pageLocale)`,
 * so hydration never sees a different locale. (Node also defines `navigator`, with the
 * build machine's locale, so a server-side call would not fail; it would be wrong.)
 */
export function browserLocale(): string {
  if (typeof navigator === "undefined") return FALLBACK_BROWSER_LOCALE;
  const candidates = navigator.languages.length > 0 ? navigator.languages : [navigator.language];
  try {
    return Intl.NumberFormat.supportedLocalesOf(candidates)[0] ?? FALLBACK_BROWSER_LOCALE;
  } catch {
    return FALLBACK_BROWSER_LOCALE;
  }
}

/**
 * Formatters for tool defaults (currency, number and date format) in the browser locale.
 * On a page in another locale an island passes `formattingLocale(page, browser)` (./formatting).
 *
 * Client-only, like `browserLocale()`: create them in an island after mount. Values shown in
 * server-rendered HTML use `contentFormatters(pageLocale)`, so there is no hydration mismatch.
 */
export function toolFormatters(locale = browserLocale()) {
  return formatters(locale);
}
