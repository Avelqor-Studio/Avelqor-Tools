// Internal links of the built site: after `astro build`, every `<a href>` and every
// `<link rel="canonical">` or `rel="alternate"` on a built page that points into the site must
// lead to a file in dist/: a built page (`/x/` → x/index.html) or a built asset. A breadcrumb,
// hub, home, footer, related-tool or language link to a page that is not built fails the build,
// in every locale: an Arabic page linking `/ar/` before the Arabic home exists, say. Links to
// other origins, fragments on the same page, `mailto:` and `tel:` are not checked.
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative, sep } from "node:path";
import { fileURLToPath } from "node:url";
import type { AstroIntegration } from "astro";

export interface BuiltHtml {
  /** Root-relative URL path of the page (`/`, `/ar/x/`, `/404.html`). */
  readonly path: string;
  readonly html: string;
}

export interface BrokenLink {
  readonly page: string;
  readonly href: string;
}

const decode = (value: string): string =>
  value.replaceAll("&quot;", '"').replaceAll("&#39;", "'").replaceAll("&amp;", "&");

/** The hrefs of a page's links and of its canonical and alternate `<link>` elements. */
export function pageHrefs(html: string): string[] {
  const markup = html.replace(/<(script|style)\b[^>]*>[\s\S]*?<\/\1>/gi, "");
  const hrefs: string[] = [];
  for (const [tag = ""] of markup.matchAll(/<(?:a|link)\b[^>]*>/gi)) {
    if (/^<link/i.test(tag) && !/\srel\s*=\s*["']?(?:canonical|alternate)\b/i.test(tag)) continue;
    const match = /\shref\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'>]+))/i.exec(tag);
    const href = match?.[1] ?? match?.[2] ?? match?.[3];
    if (href !== undefined) hrefs.push(decode(href));
  }
  return hrefs;
}

/**
 * The links of `pages` that point into `origin` (or are root-relative or relative) and lead to no
 * file: `exists` gets the decoded path without query or fragment (`/a/`, `/favicon.ico`).
 */
export function brokenLinks(
  pages: readonly BuiltHtml[],
  exists: (path: string) => boolean,
  origin: string,
): BrokenLink[] {
  const site = new URL(origin);
  return pages.flatMap((page) =>
    pageHrefs(page.html).flatMap((href): BrokenLink[] => {
      if (/^(?:mailto|tel):/i.test(href) || href.startsWith("#")) return [];
      const url = new URL(href, new URL(page.path, site));
      if (url.origin !== site.origin) return [];
      return exists(decodeURIComponent(url.pathname)) ? [] : [{ page: page.path, href }];
    }),
  );
}

function htmlFiles(dist: string): string[] {
  return readdirSync(dist, { recursive: true, withFileTypes: true })
    .filter((entry) => entry.isFile() && entry.name.endsWith(".html"))
    .map((entry) => join(entry.parentPath, entry.name));
}

/** Whether a URL path leads to a file in `dist`, as Cloudflare Pages serves it. */
export function inDist(dist: string, path: string): boolean {
  const file = join(dist, ...path.split("/"), ...(path.endsWith("/") ? ["index.html"] : []));
  return existsSync(file) && statSync(file).isFile();
}

/** Fails `astro build` when a built page links a page or file that is not in the build. */
export function linkCheckIntegration(): AstroIntegration {
  let origin = "";
  return {
    name: "avelqor:link-check",
    hooks: {
      "astro:config:done": ({ config }) => {
        if (!config.site) throw new Error("astro.config.mjs must set `site` for the link check");
        origin = config.site;
      },
      "astro:build:done": ({ dir }) => {
        const dist = fileURLToPath(dir);
        const pages = htmlFiles(dist).map((file) => {
          const rel = relative(dist, file).split(sep).join("/");
          const path = rel === "index.html" ? "/" : `/${rel.replace(/(^|\/)index\.html$/, "$1")}`;
          return { path, html: readFileSync(file, "utf8") };
        });
        const broken = brokenLinks(pages, (path) => inDist(dist, path), origin);
        if (broken.length > 0)
          throw new Error(
            `Links to pages that are not built:\n- ${broken.map((b) => `${b.page} → ${b.href}`).join("\n- ")}`,
          );
      },
    },
  };
}
