// /sitemap.xml: every built indexable page and nothing else. The paths come from
// the route builders the pages themselves use, so a page is listed exactly when it is built, with
// <lastmod> from its `updated` field where it has one (home pages, directory, blog index and
// /licenses/ have none, so get none): tools and published hubs and text pages (_site-paths.ts, drafts never in production), the
// directory (_directory-paths.ts), the blog (_blog-paths.ts), each locale home with reviewed
// content, and /licenses/. The 404 page, dev fixtures, unpublished locales and the locales kept out
// of search (`i18nConfig.noindex`) and the pages held back in `NOINDEX_PAGES` (decision
// 047) are never listed, so IndexNow never sends them.
// tests/e2e/seo.spec.ts compares the result with the HTML files in dist/.
import type { APIRoute } from "astro";
import {
  i18nConfig,
  isIndexableLocale,
  isIndexablePath,
  localeHomes,
  localizedPath,
} from "../i18n";
import { articlePath } from "../lib/blog";
import { type SitemapEntry, sitemapXml } from "../lib/seo";
import { sectionPath } from "../lib/site";
import { articlePaths, blogIndexPaths } from "./_blog-paths";
import { directoryPaths } from "./_directory-paths";
import { sitePaths } from "./_site-paths";

/** The licenses page (src/pages/licenses.astro) is built in English on every build. */
const ALWAYS = ["/licenses/"];

export const GET: APIRoute = async ({ site }) => {
  if (!site) throw new Error("astro.config.mjs must set `site` for the sitemap");
  const paths: SitemapEntry[] = [...ALWAYS];
  for (const locale of i18nConfig.enabled.filter((locale) => isIndexableLocale(locale))) {
    if (localeHomes[locale] !== undefined) paths.push(localizedPath(localeHomes, locale));
    // `updated` is the page's own date: tool, hub and text-page copy (the byline's date).
    for (const { params, props } of await sitePaths(locale))
      paths.push({
        path: localizedPath({ [locale]: params.slug }, locale),
        updated: props.kind === "tool" ? props.data.updated : props.entry.data.updated,
      });
    if ((await directoryPaths(locale)).length > 0) paths.push(sectionPath("tools", locale));
    for (const { params } of await blogIndexPaths(locale))
      paths.push(`${sectionPath("blog", locale)}${params.page ? `${params.page}/` : ""}`);
    for (const { params, props } of await articlePaths(locale))
      paths.push({ path: articlePath(params.slug, locale), updated: props.article.updated });
  }
  const indexable = paths.filter((entry) =>
    isIndexablePath(typeof entry === "string" ? entry : entry.path),
  );
  return new Response(sitemapXml(indexable, site), {
    headers: { "Content-Type": "application/xml; charset=utf-8" },
  });
};
