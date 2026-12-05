// What the shared page chrome (header, footer, search) needs to know about the site in one locale:
// the live-tool catalog, which hubs and text pages are published, and whether the blog has an
// article. src/lib/site/load.ts builds it from the registry and the content collections; dev
// fixtures build their own with labelled sample data. Nothing here links an unpublished page.
import { i18nConfig, type Locale, localizedPath, type Slugs, type UiKey } from "../../i18n";
import type { Registry } from "../../tools/registry";
import type { CategoryId } from "../../tools/types";
import { buildCatalog, type CatalogTool, publishedHubPaths, type ToolText } from "../catalog";

/** The planned text pages; each is linked only once published in a locale. */
export const SITE_PAGE_IDS = [
  "about",
  "who-built-this",
  "contact",
  "methodology",
  "privacy",
  "terms",
  "cookies",
  "licenses",
] as const;

export type SitePageId = (typeof SITE_PAGE_IDS)[number];

const PAGE_LABELS: Readonly<Record<SitePageId, UiKey>> = {
  about: "page.about",
  "who-built-this": "page.whoBuiltThis",
  contact: "page.contact",
  methodology: "page.methodology",
  privacy: "page.privacy",
  terms: "page.terms",
  cookies: "page.cookies",
  licenses: "page.licenses",
};

/** Legal pages: an Arabic page links the English version, labelled "(English)". */
const LEGAL: ReadonlySet<SitePageId> = new Set(["privacy", "terms", "cookies", "licenses"]);

export interface SiteContext {
  readonly locale: Locale;
  /** Live tools with reviewed content in this locale. */
  readonly catalog: readonly CatalogTool[];
  /** Published hub pages in this locale, by category. */
  readonly hubPaths: ReadonlyMap<CategoryId, string>;
  /** Locales each text page is published in. */
  readonly pages: ReadonlyMap<SitePageId, ReadonlySet<Locale>>;
  /** Whether /blog/ is published in this locale (at least one published article). */
  readonly blog: boolean;
  /** Whether /tools/ is published in this locale. */
  readonly directory: boolean;
  /** Locale homes with reviewed content, for the language switcher. */
  readonly homes: Slugs;
  /** Dev fixtures only: the context is sample data and the page says so. */
  readonly sample?: boolean;
}

export interface PageLink {
  readonly href: string;
  readonly label: UiKey;
  /** Set when the link leads to a page in another language than the current page. */
  readonly hreflang?: Locale;
}

/** The link to a text page from a page in `site.locale`, or null while it is not published. */
export function pageLink(site: SiteContext, id: SitePageId): PageLink | null {
  const locales = site.pages.get(id);
  if (!locales) return null;
  if (locales.has(site.locale)) {
    return { href: localizedPath({ [site.locale]: id }, site.locale), label: PAGE_LABELS[id] };
  }
  const fallback = i18nConfig.defaultLocale;
  if (LEGAL.has(id) && locales.has(fallback)) {
    return {
      href: localizedPath({ [fallback]: id }, fallback),
      label: PAGE_LABELS[id],
      hreflang: fallback,
    };
  }
  return null;
}

/**
 * The byline's link to Who built this: the page in `site.locale` where it is
 * published, else the default locale's with `hreflang`, so an Arabic tool page never links
 * an unbuilt `/ar/who-built-this/`; null while neither is published.
 */
export function authorLink(
  site: Pick<SiteContext, "locale" | "pages">,
): Omit<PageLink, "label"> | null {
  const locales = site.pages.get("who-built-this");
  if (locales?.has(site.locale))
    return { href: localizedPath({ [site.locale]: "who-built-this" }, site.locale) };
  const fallback = i18nConfig.defaultLocale;
  if (locales?.has(fallback))
    return { href: localizedPath({ [fallback]: "who-built-this" }, fallback), hreflang: fallback };
  return null;
}

/** Root-relative path of a site section in `locale` (`""` is the locale home). */
export function sectionPath(slug: "" | "tools" | "blog", locale: Locale): string {
  return localizedPath({ [locale]: slug }, locale);
}

/**
 * Locales besides the default whose tools directory (`/<locale>/tools/`) is published. None yet:
 * the Arabic pilot publishes its home, hubs and tool pages only, and a directory of one or
 * three tools would be a thin page. Without it, that locale's header, footer, Home and 404 show no
 * search and no "All tools" link.
 */
const DIRECTORY_LOCALES: readonly Locale[] = [];

const directoryLocale = (locale: Locale): boolean =>
  locale === i18nConfig.defaultLocale || DIRECTORY_LOCALES.includes(locale);

export interface SiteContextInput {
  readonly locale: Locale;
  readonly registry: Registry;
  /** Each live tool's text in `locale` (from its content file in production). */
  readonly texts: ReadonlyMap<string, ToolText>;
  readonly pages: ReadonlyMap<SitePageId, ReadonlySet<Locale>>;
  readonly blog: boolean;
  readonly homes: Slugs;
}

/**
 * The site context from its parts: `loadSiteContext()` passes the content collections' data;
 * component tests pass fixtures, so they never depend on a generated content store.
 */
export function createSiteContext(input: SiteContextInput): SiteContext {
  const { locale, registry, texts, pages, blog, homes } = input;
  return {
    locale,
    catalog: buildCatalog(registry, texts, locale),
    hubPaths: publishedHubPaths(registry, locale),
    pages,
    blog,
    // The directory is built for a locale whose home is published with reviewed UI and that
    // publishes a directory (DIRECTORY_LOCALES).
    directory: homes[locale] !== undefined && directoryLocale(locale),
    homes,
  };
}
