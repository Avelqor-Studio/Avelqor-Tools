// IndexNow submission. The workflow .github/workflows/indexnow.yml runs it on a
// push to main only when the repo variable SITE_LIVE is "true"; locally it is a dry run.
//
//   node scripts/indexnow.ts --old <sitemap.xml|none> --new <sitemap.xml>
//       prints the changed URLs: in one sitemap and not the other (added pages, and removed pages
//       so search engines recrawl them and see the 404 or redirect) or with a changed <lastmod>. Dry run: nothing is sent.
//   ... --wait-for <sha>   first polls https://tools.avelqor.com/version.txt until it shows <sha>
//                          (every 20 s, at most 15 min), so only the live deploy is submitted.
//   ... --submit           sends the URLs to the IndexNow API. Refused unless SITE_LIVE=true.
//
// The key is public by design: IndexNow verifies it by fetching /<key>.txt from the site.
import { existsSync, readFileSync } from "node:fs";
import { parseArgs } from "node:util";
import { sitemapLastmods, sitemapUrls } from "../src/lib/seo/index.ts";

export const INDEXNOW_KEY = "e85bdb6c35ea02c6087276c97f1cfc8a";
export const HOST = "tools.avelqor.com";
const ORIGIN = `https://${HOST}`;
const ENDPOINT = "https://api.indexnow.org/indexnow";
/** The IndexNow API accepts at most 10,000 URLs per request. */
const BATCH = 10_000;

/** The key file the site serves at /<key>.txt. */
export const keyFile = (key = INDEXNOW_KEY) => `public/${key}.txt`;

/**
 * URLs added to or removed from the sitemap, plus URLs whose `<lastmod>` changed (added, dropped
 * or edited); sorted, unique, only URLs on the production host.
 */
export function changedUrls(oldXml: string | null, newXml: string): string[] {
  const before = new Set(oldXml === null ? [] : sitemapUrls(oldXml));
  const after = new Set(sitemapUrls(newXml));
  const oldDates = oldXml === null ? new Map<string, string>() : sitemapLastmods(oldXml);
  const newDates = sitemapLastmods(newXml);
  const changed = new Set([
    ...[...after].filter((url) => !before.has(url)),
    ...[...before].filter((url) => !after.has(url)),
    ...[...after].filter((url) => before.has(url) && oldDates.get(url) !== newDates.get(url)),
  ]);
  for (const url of changed) {
    if (new URL(url).host !== HOST) throw new Error(`${url} is not on ${HOST}`);
  }
  return [...changed].toSorted();
}

/** The request bodies for the IndexNow API (one per batch). */
export function payloads(urls: readonly string[], key = INDEXNOW_KEY) {
  const bodies = [];
  for (let start = 0; start < urls.length; start += BATCH) {
    bodies.push({
      host: HOST,
      key,
      keyLocation: `${ORIGIN}/${key}.txt`,
      urlList: urls.slice(start, start + BATCH),
    });
  }
  return bodies;
}

async function waitForDeploy(sha: string, timeoutMs = 15 * 60_000, everyMs = 20_000) {
  const deadline = Date.now() + timeoutMs;
  for (;;) {
    try {
      const response = await fetch(`${ORIGIN}/version.txt`, { cache: "no-store" });
      const live = (await response.text()).trim();
      if (response.ok && live === sha) return;
      console.log(`version.txt shows ${live || "(empty)"}; waiting for ${sha}`);
    } catch (error) {
      console.log(`version.txt not reachable: ${(error as Error).message}`);
    }
    if (Date.now() + everyMs > deadline)
      throw new Error(`Deploy of ${sha} not live after ${timeoutMs / 60_000} min`);
    await new Promise((resolve) => setTimeout(resolve, everyMs));
  }
}

async function main() {
  const { values } = parseArgs({
    options: {
      old: { type: "string" },
      new: { type: "string" },
      "wait-for": { type: "string" },
      submit: { type: "boolean", default: false },
    },
  });
  if (!values.new || !values.old)
    throw new Error(
      "Usage: --old <sitemap.xml|none> --new <sitemap.xml> [--wait-for <sha>] [--submit]",
    );
  const read = (file: string) => (existsSync(file) ? readFileSync(file, "utf8") : null);
  const newXml = read(values.new);
  if (newXml === null) throw new Error(`No sitemap at ${values.new}`);
  const urls = changedUrls(values.old === "none" ? null : read(values.old), newXml);

  console.log(`${urls.length} changed URL(s):`);
  for (const url of urls) console.log(`  ${url}`);
  if (!values.submit) {
    console.log("Dry run: nothing was sent.");
    return;
  }
  if (process.env["SITE_LIVE"] !== "true")
    throw new Error('Refusing to submit: SITE_LIVE is not "true" (the site is not launched)');
  if (readFileSync(keyFile(), "utf8").trim() !== INDEXNOW_KEY)
    throw new Error(`${keyFile()} does not hold the key`);
  if (values["wait-for"]) await waitForDeploy(values["wait-for"]);
  if (urls.length === 0) return;
  for (const body of payloads(urls)) {
    const response = await fetch(ENDPOINT, {
      method: "POST",
      headers: { "Content-Type": "application/json; charset=utf-8" },
      body: JSON.stringify(body),
    });
    console.log(`IndexNow: HTTP ${response.status} for ${body.urlList.length} URL(s)`);
    if (response.status !== 200 && response.status !== 202)
      throw new Error(`IndexNow rejected the submission: HTTP ${response.status}`);
  }
}

if (import.meta.main) {
  main().catch((error: unknown) => {
    console.error((error as Error).message);
    process.exit(1);
  });
}
