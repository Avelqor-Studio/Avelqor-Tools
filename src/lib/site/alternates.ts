// A page's published counterparts per locale, for the language switcher. Every
// page loader builds its `PagePaths` here, from what is published in each locale: a counterpart
// that is missing or a draft is simply absent, and the switcher falls back to that locale's home
// (or shows no link). Slug rules are unchanged: flat pages go through `localizedPath`,
// articles through `articlePath`.
import {
  i18nConfig,
  type Locale,
  localizedPath,
  type PagePaths,
  pagePaths,
  type Slugs,
} from "../../i18n";
import { articlePath } from "../blog";

type Published = ReadonlySet<Locale> | readonly Locale[];

const each = (locales: Published, path: (locale: Locale) => string): PagePaths => {
  const published = new Set(locales);
  return Object.fromEntries(
    i18nConfig.enabled
      .filter((locale) => published.has(locale))
      .map((locale) => [locale, path(locale)]),
  );
};

/** A tool or hub: its `slugs` list exactly the locales with reviewed content. */
export const slugPaths = (slugs: Slugs): PagePaths => pagePaths(slugs);

/** A text page (`/about/`, `/ar/about/`) in the locales it is published in. */
export const textPagePaths = (id: string, locales: Published): PagePaths =>
  each(locales, (locale) => localizedPath({ [locale]: id }, locale));

/** A site section (`/tools/`, `/blog/`) in the locales it is published in. */
export const sectionPaths = (slug: "tools" | "blog", locales: Published): PagePaths =>
  each(locales, (locale) => localizedPath({ [locale]: slug }, locale));

/** An article (`/blog/<id>/`, `/ar/blog/<id>/`) in the locales it is published in. */
export const articlePaths = (id: string, locales: Published): PagePaths =>
  each(locales, (locale) => articlePath(id, locale));
