// Build checks for publishing pages in a locale, used by src/pages/_site-paths.ts: the UI
// strings a locale's pages render (the scoped UI gate) and the pages a tool page's breadcrumb trail
// links, which must be built in the same locale.
import { i18nConfig, type Locale, localeHomes, type Slugs, type UiScope } from "../../i18n";
import type { Registry, SiteRoute } from "../../tools/registry";
import type { ToolMeta } from "../../tools/types";

/**
 * The UI strings a locale's pages render: the chrome, plus the `strings` scope of each tool in
 * `published`. The tools of `registry` that are not published there are ignored.
 */
export function uiScope(published: readonly ToolMeta[], registry: Registry): UiScope {
  return {
    published: published.flatMap((tool) => tool.strings),
    claimed: registry.tools.flatMap((tool) => tool.strings),
  };
}

/**
 * Fails the build when a tool page in `locale` would link a breadcrumb to a page that is not built
 * (breadcrumbs): the locale home and the tool's hub must be published in that locale too.
 */
export function assertTrail(
  routes: readonly SiteRoute[],
  locale: Locale,
  homes: Slugs = localeHomes,
): void {
  if (locale === i18nConfig.defaultLocale) return;
  const hubs = new Set(routes.flatMap((route) => (route.kind === "hub" ? [route.hub.id] : [])));
  for (const route of routes) {
    if (route.kind !== "tool") continue;
    const where = `Tool "${route.tool.id}" is published in "${locale}", but`;
    if (homes[locale] === undefined)
      throw new Error(`${where} the "${locale}" home is not (localeHomes)`);
    if (!hubs.has(route.tool.category))
      throw new Error(`${where} its hub "${route.tool.category}" is not (HUB_LOCALES)`);
  }
}
