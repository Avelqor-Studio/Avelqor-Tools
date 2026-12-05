import { describe, expect, it } from "vitest";
import { robotsTxt, SITEMAP_PATH, sitemapLastmods, sitemapUrls, sitemapXml } from ".";

const SITE = "https://tools.avelqor.com";

describe("sitemapXml", () => {
  it("lists absolute, sorted, unique page URLs in the sitemap namespace", () => {
    const xml = sitemapXml(["/tools/", "/", "/exif-remover/", "/tools/"], SITE);
    expect(xml).toBe(
      [
        '<?xml version="1.0" encoding="UTF-8"?>',
        '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">',
        "  <url><loc>https://tools.avelqor.com/</loc></url>",
        "  <url><loc>https://tools.avelqor.com/exif-remover/</loc></url>",
        "  <url><loc>https://tools.avelqor.com/tools/</loc></url>",
        "</urlset>",
        "",
      ].join("\n"),
    );
  });

  it("includes Arabic and nested pages as given", () => {
    const urls = sitemapUrls(sitemapXml(["/ar/tools/", "/blog/page/2/", "/ar/blog/a-b/"], SITE));
    expect(urls).toEqual([
      "https://tools.avelqor.com/ar/blog/a-b/",
      "https://tools.avelqor.com/ar/tools/",
      "https://tools.avelqor.com/blog/page/2/",
    ]);
  });

  it("rejects anything that is not a root-relative page path with a trailing slash", () => {
    for (const bad of ["tools/", "/tools", "/a//b/", "https://x.test/"])
      expect(() => sitemapXml([bad], SITE), bad).toThrow();
  });

  it("is empty but valid without pages", () => {
    expect(sitemapUrls(sitemapXml([], SITE))).toEqual([]);
  });
});

describe("sitemap lastmod", () => {
  it("emits lastmod as YYYY-MM-DD from updated, and none without it", () => {
    const xml = sitemapXml(
      [{ path: "/b/", updated: new Date("2026-11-12") }, { path: "/a/" }, "/c/"],
      SITE,
    );
    expect(xml).toContain(
      "  <url><loc>https://tools.avelqor.com/b/</loc><lastmod>2026-11-12</lastmod></url>",
    );
    expect(xml).toContain("  <url><loc>https://tools.avelqor.com/a/</loc></url>");
    expect(xml).toContain("  <url><loc>https://tools.avelqor.com/c/</loc></url>");
    expect(sitemapLastmods(xml)).toEqual(new Map([[`${SITE}/b/`, "2026-11-12"]]));
  });

  it("keeps the latest date when a path is listed twice", () => {
    const xml = sitemapXml(
      [
        { path: "/a/", updated: new Date("2026-11-12") },
        { path: "/a/", updated: new Date("2026-10-01") },
        { path: "/a/" },
      ],
      SITE,
    );
    expect(xml.match(/<url>/g)).toHaveLength(1);
    expect(sitemapLastmods(xml).get(`${SITE}/a/`)).toBe("2026-11-12");
  });
});

describe("robotsTxt", () => {
  it("names every search and training crawler, allows all, and lists the sitemap", () => {
    const group = (agent: string) => `User-agent: ${agent}\nAllow: /\n`;
    const agents = [
      "Googlebot",
      "Bingbot",
      "OAI-SearchBot",
      "ChatGPT-User",
      "PerplexityBot",
      "Perplexity-User",
      "Claude-SearchBot",
      "Claude-User",
      "GPTBot",
      "ClaudeBot",
      "Google-Extended",
      "CCBot",
      "*",
    ];
    const robots = robotsTxt(SITE);
    expect(robots).toBe(`${agents.map(group).join("\n")}\nSitemap: ${SITE}${SITEMAP_PATH}\n`);
    expect(robots).not.toMatch(/Disallow/i);
  });
});
