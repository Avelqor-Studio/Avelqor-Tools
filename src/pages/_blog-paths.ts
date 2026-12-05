// Blog routes of one locale, shared by src/pages/blog/* and src/pages/ar/blog/*. The `_`
// prefix keeps this file out of the router. Only published articles build; with none, neither the
// index nor any article exists (the Blog link appears once the first article is published).
// A locale other than English also needs its reviewed UI strings.
import { assertReviewedUi, type Locale } from "../i18n";
import { paginate, summarize } from "../lib/blog";
import { articlePaths as articleCounterparts, sectionPaths } from "../lib/site/alternates";
import { articleLocales, publishedArticles, sectionLocales } from "../lib/site/load";

const articleId = (entryId: string) => entryId.split("/")[0] ?? entryId;

export async function blogIndexPaths(locale: Locale) {
  const entries = await publishedArticles(locale);
  assertReviewedUi(locale, entries.length);
  if (entries.length === 0) return [];
  const articles = entries.map((entry) =>
    summarize(articleId(entry.id), entry.data, entry.body ?? "", locale),
  );
  const pages = paginate(articles);
  const paths = sectionPaths("blog", (await sectionLocales()).blog);
  return pages.map((items, index) => ({
    params: { page: index === 0 ? undefined : `page/${index + 1}` },
    // Only page 1 has counterparts: page numbers differ between locales.
    props: {
      articles: items,
      current: index + 1,
      total: pages.length,
      locale,
      paths: index === 0 ? paths : {},
    },
  }));
}

export async function articlePaths(locale: Locale) {
  const entries = await publishedArticles(locale);
  assertReviewedUi(locale, entries.length);
  return Promise.all(
    entries.map(async (entry) => ({
      params: { slug: articleId(entry.id) },
      props: {
        paths: articleCounterparts(articleId(entry.id), await articleLocales(articleId(entry.id))),
        entry,
        article: summarize(articleId(entry.id), entry.data, entry.body ?? "", locale),
        locale,
      },
    })),
  );
}
