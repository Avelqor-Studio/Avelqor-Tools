import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { sitemapXml } from "../src/lib/seo";
import { changedUrls, HOST, INDEXNOW_KEY, keyFile, payloads } from "./indexnow";

const SITE = `https://${HOST}`;

describe("IndexNow", () => {
  it("serves the key from public/<key>.txt (verified by the IndexNow API)", () => {
    expect(INDEXNOW_KEY).toMatch(/^[0-9a-f]{32}$/);
    expect(readFileSync(keyFile(), "utf8").trim()).toBe(INDEXNOW_KEY);
  });

  it("submits the URLs that entered or left the sitemap, sorted", () => {
    const before = sitemapXml(["/", "/image/", "/exif-remover/"], SITE);
    const after = sitemapXml(["/", "/exif-remover/", "/tools/"], SITE);
    expect(changedUrls(before, after)).toEqual([`${SITE}/image/`, `${SITE}/tools/`]);
    expect(changedUrls(after, after)).toEqual([]);
  });

  it("submits a URL whose lastmod changed, was added or was dropped, and nothing else", () => {
    const day = (iso: string) => new Date(`${iso}T00:00:00Z`);
    const before = sitemapXml(
      [
        { path: "/a/", updated: day("2026-11-01") },
        { path: "/b/", updated: day("2026-11-01") },
        { path: "/c/", updated: day("2026-11-01") },
        { path: "/d/" },
        { path: "/e/" },
      ],
      SITE,
    );
    const after = sitemapXml(
      [
        { path: "/a/", updated: day("2026-11-12") },
        { path: "/b/", updated: day("2026-11-01") },
        { path: "/c/" },
        { path: "/d/", updated: day("2026-11-12") },
        { path: "/e/" },
      ],
      SITE,
    );
    expect(changedUrls(before, after)).toEqual([`${SITE}/a/`, `${SITE}/c/`, `${SITE}/d/`]);
    expect(changedUrls(before, before)).toEqual([]);
  });

  it("lists a URL once when it is added with a lastmod", () => {
    const after = sitemapXml([{ path: "/a/", updated: new Date("2026-11-12") }], SITE);
    expect(changedUrls(sitemapXml([], SITE), after)).toEqual([`${SITE}/a/`]);
  });

  it("treats a missing previous sitemap as empty: every URL is new", () => {
    const after = sitemapXml(["/", "/tools/"], SITE);
    expect(changedUrls(null, after)).toEqual([`${SITE}/`, `${SITE}/tools/`]);
  });

  it("refuses URLs on another host", () => {
    expect(() => changedUrls(null, sitemapXml(["/"], "https://avelqor-tools.pages.dev"))).toThrow(
      /not on tools\.avelqor\.com/,
    );
  });

  it("builds API bodies with the key location, 10,000 URLs at most per request", () => {
    const urls = Array.from({ length: 10_001 }, (_, i) => `${SITE}/p${i}/`);
    const bodies = payloads(urls);
    expect(bodies).toHaveLength(2);
    expect(bodies[0]).toMatchObject({
      host: HOST,
      key: INDEXNOW_KEY,
      keyLocation: `${SITE}/${INDEXNOW_KEY}.txt`,
    });
    expect(bodies[0]?.urlList).toHaveLength(10_000);
    expect(bodies[1]?.urlList).toEqual([`${SITE}/p10000/`]);
  });
});
