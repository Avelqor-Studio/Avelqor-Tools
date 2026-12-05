import { type Locale, localizedPath, t } from "../../i18n";
import { getHub, type Hub } from "../../tools/registry";
import type { ToolMeta } from "../../tools/types";

// The only breadcrumb builder: Breadcrumbs.astro renders its result and the
// BreadcrumbList JSON-LD is built from the same array, so the two always match.

export interface Crumb {
  readonly name: string;
  /** Root-relative path with a trailing slash; the last crumb's is the page's own path. */
  readonly path: string;
}

/** Home › Hub. The hub is named from the UI strings, as in every tool trail below it. */
export function hubBreadcrumbs(hub: Hub, locale: Locale): readonly Crumb[] {
  return [
    { name: t("breadcrumb.home", {}, locale), path: localizedPath({ [locale]: "" }, locale) },
    { name: t(`hub.${hub.id}`, {}, locale), path: localizedPath(hub.slugs, locale) },
  ];
}

/** Home › Hub › Tool, the hub trail plus the tool. `toolName` is the page's h1. */
export function toolBreadcrumbs(
  tool: Pick<ToolMeta, "category" | "slugs">,
  toolName: string,
  locale: Locale,
): readonly Crumb[] {
  return [
    ...hubBreadcrumbs(getHub(tool.category), locale),
    { name: toolName, path: localizedPath(tool.slugs, locale) },
  ];
}
