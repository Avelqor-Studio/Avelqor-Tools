/// <reference types="node" />
import { existsSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

// Launch check only (`pnpm check:launch`, Vitest mode "launch"; CI runs it after the build when
// SITE_LIVE=true): every source link on the built /licenses/ answers HTTP 200, after redirects.
// Not part of `pnpm test` or the build, which stay offline.
const PAGE = "dist/licenses/index.html";

async function status(url: string): Promise<number> {
  const head = await fetch(url, { method: "HEAD", redirect: "follow" });
  if (head.status !== 405 && head.status !== 403) return head.status;
  // Some hosts refuse HEAD; a GET whose body is dropped answers the same question.
  const get = await fetch(url, { redirect: "follow" });
  await get.body?.cancel();
  return get.status;
}

describe.runIf(import.meta.env.MODE === "launch")("licenses page (launch check)", () => {
  it("every source link returns HTTP 200", async () => {
    expect(existsSync(PAGE), `${PAGE} is missing: run pnpm build first`).toBe(true);
    const html = readFileSync(PAGE, "utf8");
    const urls = [
      ...new Set(
        [...html.matchAll(/<a\b[^>]*\bdata-source-link\b[^>]*>/g)].map((match) =>
          (match[0].match(/\bhref="([^"]+)"/)?.[1] ?? "").replaceAll("&amp;", "&"),
        ),
      ),
    ].sort();
    expect(urls.length).toBeGreaterThan(0);
    const results = await Promise.all(urls.map(async (url) => `${await status(url)} ${url}`));
    console.log(results.join("\n"));
    expect(results.filter((result) => !result.startsWith("200 "))).toEqual([]);
  }, 60_000);
});
