// Tool and hub pages of one locale, shared by src/pages/[slug].astro (English, /<slug>/) and
// src/pages/ar/[slug].astro (Arabic, /ar/<slug>/). The `_` prefix keeps this file out of the
// router. siteRoutes() lists every live tool and every hub with a live tool that has a slug in the
// locale, and fails the build when two of them claim one slug. A slug in a locale means reviewed
// content exists there, so a locale without reviewed pages builds nothing. Each tool's
// copy and body are filled once, here, from one run of its logic; the filled copy
// also names the tool on the other pages that link to it.
import { getCollection, getEntry } from "astro:content";
import type { ToolSummaries } from "../components/layout/tool-links";
import { assertReviewedUi, type Locale, localeHomes, localizedPath } from "../i18n";
import { SITE_PAGE_IDS } from "../lib/site";
import { loadToolPages } from "../lib/site/load";
import { assertTrail, uiScope } from "../lib/site/publish";
import { registry, siteRoutes } from "../tools/registry";

/**
 * Text pages published in `locale`: drafts only on the dev server. They share
 * the flat namespace with tools and hubs, so a slug claimed twice fails the build.
 */
async function textPages(locale: Locale, taken: ReadonlySet<string>) {
  const known: readonly string[] = SITE_PAGE_IDS;
  const entries = await getCollection(
    "pages",
    (entry) => entry.id.endsWith(`/${locale}`) && (!entry.data.draft || import.meta.env.DEV),
  );
  return entries.map((entry) => {
    const slug = entry.id.split("/")[0] ?? "";
    if (!known.includes(slug)) throw new Error(`Text page "${slug}" is not in SITE_PAGE_IDS`);
    if (taken.has(slug))
      throw new Error(`Route "/${slug}/" is claimed by a text page and a tool or hub`);
    return { slug, entry };
  });
}

/**
 * The static path of a locale's home (`/ar/`) for a rest route, or none: a locale other than the
 * default gets its home once `localeHomes` lists it, which needs its chrome strings, Home's
 * included, reviewed.
 */
export function homePaths(locale: Locale) {
  if (localeHomes[locale] === undefined) return [];
  assertReviewedUi(locale, 1, undefined, uiScope([], registry));
  return [{ params: { home: undefined } }];
}

export async function sitePaths(locale: Locale) {
  const routes = siteRoutes(registry, locale);
  const pages = await textPages(locale, new Set(routes.map((route) => route.slug)));

  // A page in another locale shows only reviewed strings, never English fallbacks: the
  // chrome and the strings of the tools published there.
  const tools = routes.flatMap((route) => (route.kind === "tool" ? [route.tool] : []));
  assertReviewedUi(locale, routes.length + pages.length, undefined, uiScope(tools, registry));
  assertTrail(routes, locale);
  for (const route of routes) {
    // Every locale uses the English slug; localizedPath() throws on any other slug.
    localizedPath(route.kind === "tool" ? route.tool.slugs : route.hub.slugs, locale);
  }

  const toolPages = await loadToolPages(locale);
  // A related or next-step tool without a page in `locale` links its default-locale page, named
  // from the locale's UI strings, so it needs no summary here (tool-links.ts).
  const summaries: ToolSummaries = new Map(
    [...toolPages].map(([id, { data }]) => [id, { h1: data.h1, subtitle: data.subtitle }]),
  );

  const pagePaths = pages.map(({ slug, entry }) => ({
    params: { slug },
    props: { kind: "page", entry, locale } as const,
  }));

  const toolAndHubPaths = await Promise.all(
    routes.map(async (route) => {
      if (route.kind === "tool") {
        const page = toolPages.get(route.tool.id);
        if (!page) throw new Error(`No page data for tool "${route.tool.id}"`);
        return {
          params: { slug: route.slug },
          props: { kind: "tool", tool: route.tool, ...page, summaries, locale } as const,
        };
      }
      const entry = await getEntry("categories", `${route.hub.id}/${locale}`);
      if (!entry) throw new Error(`No content for hub "${route.hub.id}" in ${locale}`);
      return {
        params: { slug: route.slug },
        props: { kind: "hub", hub: route.hub, entry, summaries, locale } as const,
      };
    }),
  );
  return [...toolAndHubPaths, ...pagePaths];
}

/** Props of one tool or hub page, as returned by sitePaths(). */
export type SitePageProps = Awaited<ReturnType<typeof sitePaths>>[number]["props"];
