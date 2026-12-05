// The tools directory route of one locale: /tools/ and /ar/tools/. Built only when the
// locale has a live tool and its home is published with reviewed UI strings; the header
// and footer link it under the same condition (SiteContext.directory). The `_` prefix keeps this
// file out of the router.
import { assertReviewedUi, type Locale } from "../i18n";
import { sectionPaths } from "../lib/site/alternates";
import { loadSiteContext, sectionLocales } from "../lib/site/load";

export async function directoryPaths(locale: Locale) {
  const site = await loadSiteContext(locale);
  const build = site.directory && site.catalog.length > 0;
  assertReviewedUi(locale, build ? 1 : 0);
  const paths = sectionPaths("tools", (await sectionLocales()).tools);
  return build ? [{ params: { rest: undefined }, props: { site, locale, paths } }] : [];
}
