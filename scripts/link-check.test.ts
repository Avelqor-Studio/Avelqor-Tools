import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { brokenLinks, inDist, pageHrefs } from "./link-check.ts";

const ORIGIN = "https://tools.avelqor.com";
const built = new Set([
  "/",
  "/finance/",
  "/loan-calculator/",
  "/favicon.ico",
  "/ar/loan-calculator/",
]);
const exists = (path: string) => built.has(path);

describe("pageHrefs", () => {
  it("reads links, canonical and alternate links, never scripts or other link elements", () => {
    const html = [
      '<link rel="canonical" href="https://tools.avelqor.com/a/">',
      '<link rel="alternate" hreflang="ar" href="/ar/a/">',
      '<link rel="preload" href="/fonts/x.woff2">',
      '<script type="application/ld+json">{"href":"/nowhere/"}</script>',
      '<a href="/b/?x=1&amp;y=2#top">B</a>',
      '<a name="anchor">no href</a>',
    ].join("");
    expect(pageHrefs(html)).toEqual(["https://tools.avelqor.com/a/", "/ar/a/", "/b/?x=1&y=2#top"]);
  });
});

describe("brokenLinks", () => {
  const page = (path: string, body: string) => ({ path, html: `<body>${body}</body>` });

  it("passes links to built pages and files, other origins, fragments, mail and phone", () => {
    const html = [
      '<a href="/">Home</a>',
      '<a href="/finance/#tools">Hub</a>',
      '<a href="../loan-calculator/?a=1">Relative</a>',
      '<a href="https://tools.avelqor.com/favicon.ico">File</a>',
      '<a href="https://avelqor.com/">Studio</a>',
      '<a href="#main">Skip</a>',
      '<a href="mailto:x@example.com">Mail</a>',
      '<a href="tel:+100">Phone</a>',
    ].join("");
    expect(brokenLinks([page("/ar/loan-calculator/", html)], exists, ORIGIN)).toEqual([]);
  });

  it("fails a link to a page that is not built: an Arabic page's /ar/ home and hub", () => {
    const html =
      '<a href="/ar/">الرئيسية</a><a href="/ar/finance/">المالية</a><a href="/">Home</a>';
    expect(brokenLinks([page("/ar/loan-calculator/", html)], exists, ORIGIN)).toEqual([
      { page: "/ar/loan-calculator/", href: "/ar/" },
      { page: "/ar/loan-calculator/", href: "/ar/finance/" },
    ]);
  });

  it("checks absolute links to the site's own origin too", () => {
    const html =
      '<link rel="alternate" hreflang="ar" href="https://tools.avelqor.com/ar/finance/">';
    expect(brokenLinks([page("/finance/", html)], exists, ORIGIN)).toEqual([
      { page: "/finance/", href: "https://tools.avelqor.com/ar/finance/" },
    ]);
  });
});

describe("inDist", () => {
  it("maps a page path to its index.html and a file path to the file", () => {
    const dist = mkdtempSync(join(tmpdir(), "link-check-"));
    try {
      mkdirSync(join(dist, "a"), { recursive: true });
      writeFileSync(join(dist, "a", "index.html"), "");
      writeFileSync(join(dist, "robots.txt"), "");
      expect(inDist(dist, "/a/")).toBe(true);
      expect(inDist(dist, "/robots.txt")).toBe(true);
      expect(inDist(dist, "/a")).toBe(false);
      expect(inDist(dist, "/b/")).toBe(false);
    } finally {
      rmSync(dist, { recursive: true, force: true });
    }
  });
});
