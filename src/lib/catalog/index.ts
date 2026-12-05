// The live-tool catalog of one locale: what Home, the tools directory, the header
// navigation, the footer tool index and search list. Built only from live tools in the registry
// with reviewed content in the locale; it is empty when there are none, and every list that reads it
// disappears then. Dev fixtures pass their own catalog (labelled sample tools), never production.
import { type Locale, localizedPath, t } from "../../i18n";
import type { ToolTileName } from "../../tool-icons";
import type { ToolIconName } from "../../tools/icons";
import type { Registry } from "../../tools/registry";
import { CATEGORY_IDS, type CategoryId } from "../../tools/types";
import type { SearchEntry } from "../search";

export interface CatalogTool extends SearchEntry {
  readonly category: CategoryId;
  /** The tool's icon key in the registry (src/tools/icons.ts). */
  readonly icon: ToolIconName;
  /** The tool's supplied tile, when it has one (src/tool-icons). */
  readonly tile?: ToolTileName;
  /** Dev fixtures only: a labelled sample tool, never a real or planned one. */
  readonly sample?: true;
}

export interface CatalogCategory {
  readonly id: CategoryId;
  readonly name: string;
  /** The hub page when it is published in this locale, else null (a heading, not a link). */
  readonly hubPath: string | null;
  readonly tools: readonly CatalogTool[];
}

/** The text a catalog needs from a tool's content file in the locale. */
export interface ToolText {
  readonly h1: string;
  readonly subtitle: string;
  readonly primaryKeyword: string;
}

/** Live tools with content in `locale`, in registry order (by id). */
export function buildCatalog(
  registry: Registry,
  texts: ReadonlyMap<string, ToolText>,
  locale: Locale,
): CatalogTool[] {
  return registry.liveTools.flatMap((tool): CatalogTool[] => {
    if (tool.slugs[locale] === undefined) return [];
    const text = texts.get(tool.id);
    if (!text) throw new Error(`No ${locale} content for live tool "${tool.id}"`);
    return [
      {
        id: tool.id,
        name: text.h1,
        summary: text.subtitle,
        category: tool.category,
        categoryName: t(`hub.${tool.category}`, {}, locale),
        path: localizedPath(tool.slugs, locale),
        keywords: [text.primaryKeyword],
        icon: tool.icon,
        ...(tool.tile ? { tile: tool.tile } : {}),
      },
    ];
  });
}

/** Hub paths of the published hubs in `locale`, by category. */
export function publishedHubPaths(
  registry: Registry,
  locale: Locale,
): ReadonlyMap<CategoryId, string> {
  return new Map(
    registry
      .liveHubs()
      // As siteRoutes() publishes them: a slug and a live tool in the locale.
      .filter(
        (hub) =>
          hub.slugs[locale] !== undefined &&
          registry.toolsByHub(hub.id).some((tool) => tool.slugs[locale] !== undefined),
      )
      .map((hub) => [hub.id, localizedPath(hub.slugs, locale)]),
  );
}

/** The catalog grouped by category in hub order; categories without a tool are left out. */
export function groupByCategory(
  tools: readonly CatalogTool[],
  hubPaths: ReadonlyMap<CategoryId, string>,
  locale: Locale,
): CatalogCategory[] {
  return CATEGORY_IDS.flatMap((id): CatalogCategory[] => {
    const inCategory = tools.filter((tool) => tool.category === id);
    if (inCategory.length === 0) return [];
    return [
      {
        id,
        name: t(`hub.${id}`, {}, locale),
        hubPath: hubPaths.get(id) ?? null,
        tools: inCategory,
      },
    ];
  });
}

/** The search index the browser receives: only the fields the matcher and the results need. */
export function searchEntries(tools: readonly CatalogTool[]): SearchEntry[] {
  return tools.map(({ id, name, summary, category, categoryName, path, keywords }) => ({
    id,
    name,
    summary,
    category,
    categoryName,
    path,
    keywords,
  }));
}

/** "Browse by category" needs at least this many published hubs. */
export const BROWSE_BY_CATEGORY_MIN_HUBS = 2;
