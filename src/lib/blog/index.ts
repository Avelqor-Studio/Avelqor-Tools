// Blog helpers: the article summary every card and list shows, reading time, and pages.
import { type Locale, localizedPath } from "../../i18n";
import type { ArticleData } from "../content/schemas";

export interface ArticleSummary {
  readonly id: string;
  readonly path: string;
  readonly title: string;
  readonly summary: string;
  readonly tag: ArticleData["tag"];
  readonly published: Date;
  readonly updated: Date;
  readonly readingMinutes: number;
  /** Dev fixtures only: a labelled sample article. */
  readonly sample?: true;
}

/** Words per minute for the reading time; rounded up, at least one minute. */
const WORDS_PER_MINUTE = 200;

/** Reading time of a Markdown body in whole minutes. Markup and link targets are not counted. */
export function readingMinutes(markdown: string): number {
  const text = markdown
    .replace(/```[\s\S]*?```/g, " ")
    .replace(/\]\([^)]*\)/g, "]")
    .replace(/[#>*_`[\]|-]/g, " ");
  const words = text.split(/\s+/).filter((word) => /[\p{L}\p{N}]/u.test(word)).length;
  return Math.max(1, Math.ceil(words / WORDS_PER_MINUTE));
}

/** The URL of an article: /blog/<id>/ and /ar/blog/<id>/ (English slugs in every locale). */
export function articlePath(id: string, locale: Locale): string {
  if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(id))
    throw new Error(`Article id "${id}" is not kebab-case`);
  return `${localizedPath({ [locale]: "blog" }, locale)}${id}/`;
}

export function summarize(
  id: string,
  data: ArticleData,
  body: string,
  locale: Locale,
): ArticleSummary {
  return {
    id,
    path: articlePath(id, locale),
    title: data.h1,
    summary: data.summary,
    tag: data.tag,
    published: data.published,
    updated: data.updated,
    readingMinutes: readingMinutes(body),
  };
}

/** Articles per blog index page. */
const ARTICLES_PER_PAGE = 12;

/** Split into pages; the first page's first article is the feature. Always at least one page. */
export function paginate<T>(items: readonly T[], size = ARTICLES_PER_PAGE): T[][] {
  const pages: T[][] = [];
  for (let start = 0; start < items.length; start += size)
    pages.push(items.slice(start, start + size));
  return pages.length > 0 ? pages : [[]];
}
