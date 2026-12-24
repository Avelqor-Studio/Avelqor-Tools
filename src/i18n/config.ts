// The site's locales. English lives at the root; Arabic launches with it at
// /ar/; the others get a subfolder once enabled. Every locale uses the English slugs.
const LOCALES = ["en", "ar", "es", "de", "pt", "fr"] as const;

export type Locale = (typeof LOCALES)[number];

/** Text direction of a locale's pages, set in the server HTML. */
export type Direction = "ltr" | "rtl";

export interface I18nConfig {
  readonly locales: readonly Locale[];
  readonly enabled: readonly Locale[];
  readonly defaultLocale: Locale;
  /** Locales written right to left; every other locale is left to right. */
  readonly rtl: readonly Locale[];
  /**
   * Locales whose pages are built but kept out of search: each page renders
   * `noindex` and no canonical, `/<locale>/*` is served with `X-Robots-Tag: noindex`, and the
   * locale gets no sitemap entry and no hreflang, in either direction. Removing a locale from this
   * list makes its pages indexable again, with nothing else to change.
   */
  readonly noindex: readonly Locale[];
}

export const i18nConfig: I18nConfig = {
  locales: LOCALES,
  // Enabled means pages may be built in that locale; a page is published there only once its
  // reviewed translation exists (its `slugs` lists the locale).
  enabled: ["en", "ar"],
  defaultLocale: "en",
  rtl: ["ar"],
  // Empty: the published Arabic pages are reviewed and approved. A locale whose pages are not
  // yet approved is listed here.
  noindex: [],
};

/** Whether pages built in `locale` may be indexed. */
export function isIndexableLocale(locale: Locale, config: I18nConfig = i18nConfig): boolean {
  return !config.noindex.includes(locale);
}

/**
 * Built pages of an indexed locale held out of search until approved. Root-relative,
 * ending in "/". A page whose path is one of these, or starts with one, is treated as a page of a
 * `noindex` locale: noindex, no canonical or `og:url`, `X-Robots-Tag: noindex`, not in the
 * sitemap, no hreflang in either direction. A top-level export and never a property of an exported
 * object: islands import `i18nConfig`, which ships in the shared client chunk, and this list is
 * server-only (it cost every tool page about 58 B there).
 *
 * The Arabic VAT calculator, until its review is approved.
 */
export const NOINDEX_PAGES: readonly string[] = ["/ar/vat-calculator/"];

/** Whether the built page at `path` (root-relative) may be indexed (`NOINDEX_PAGES`). */
export function isIndexablePath(path: string, pages: readonly string[] = NOINDEX_PAGES): boolean {
  return !pages.some((page) => path.startsWith(page));
}
