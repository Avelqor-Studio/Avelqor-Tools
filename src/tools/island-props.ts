// What a tool page passes to its island besides the island's own data: the page locale and its
// strings, the first currency's locale, and links to other live tools. Each live tool's page
// (src/tools/<id>/Page.astro) imports its island and passes these.
import { i18nConfig, type Locale, localeStrings, localizedPath, type UiStrings } from "../i18n";
import { PRESETS, type PresetId } from "./image-converter/presets";
import { registry } from "./registry";
import type { ToolMeta } from "./types";

/**
 * Islands that take a page locale and its strings. A tool whose island is not listed here can't be
 * published in another locale: it would hydrate in English, so its pages fail the build.
 */
export const LOCALIZED_ISLANDS: ReadonlySet<string> = new Set([
  "compound-interest",
  "loan-calculator",
  "profit-margin-calculator",
  "markup-calculator",
  "break-even-calculator",
  "roi-calculator",
  "vat-calculator",
]);

/**
 * The locale whose region sets the first currency of the finance calculators on a page in another
 * locale (their server HTML), before the visitor's own region is known. The Arabic pages target
 * Saudi Arabia, and their worked examples are in SAR.
 */
const CURRENCY_LOCALES: Partial<Record<Locale, string>> = { ar: "ar-SA" };

/** Fails for a page in another locale whose island takes no page locale. */
export function assertIslandLocale(id: string, locale: Locale): void {
  if (locale !== i18nConfig.defaultLocale && !LOCALIZED_ISLANDS.has(id))
    throw new Error(`The "${id}" island takes no page locale yet ("${locale}")`);
}

export interface LocaleProps {
  locale?: Locale;
  strings?: UiStrings;
}

/**
 * The page locale and the tool's strings there, on a page in another locale; nothing on a
 * default-locale page, so English pages render exactly as before.
 */
export function localeProps(tool: ToolMeta, locale: Locale): LocaleProps {
  if (locale === i18nConfig.defaultLocale) return {};
  assertIslandLocale(tool.id, locale);
  return { locale, strings: localeStrings(locale, tool.strings) };
}

/** localeProps() plus the locale that sets the first currency, for the finance calculators. */
export function currencyLocaleProps(
  tool: ToolMeta,
  locale: Locale,
): LocaleProps & { currencyLocale?: string } {
  if (locale === i18nConfig.defaultLocale) return {};
  return { ...localeProps(tool, locale), currencyLocale: CURRENCY_LOCALES[locale] ?? locale };
}

/** Path of a live tool in the page locale, or null while it isn't live or lacks a slug. */
export function livePath(id: string, locale: Locale): string | null {
  const tool = registry.getTool(id);
  if (!tool || !registry.isLive(id) || tool.slugs[locale] === undefined) return null;
  return localizedPath(tool.slugs, locale);
}

/** Live converter pages by id, for the converters' wrong-input links. */
export function converterLinks(locale: Locale): Partial<Record<PresetId, string>> {
  return Object.fromEntries(
    (Object.keys(PRESETS) as PresetId[]).flatMap((id) => {
      const path = livePath(id, locale);
      return path ? [[id, path]] : [];
    }),
  );
}
