// /version.txt: the commit this build was made from, one line. The IndexNow workflow polls
// it until the deploy of the pushed commit is live before it submits URLs. Cloudflare Pages sets
// CF_PAGES_COMMIT_SHA in its builds; a local build falls back to Git, then to "unknown".
import { execFileSync } from "node:child_process";
import type { APIRoute } from "astro";

function commit(): string {
  const fromPages = process.env["CF_PAGES_COMMIT_SHA"];
  if (fromPages && /^[0-9a-f]{40}$/.test(fromPages)) return fromPages;
  try {
    const head = execFileSync("git", ["rev-parse", "HEAD"], { encoding: "utf8" }).trim();
    return /^[0-9a-f]{40}$/.test(head) ? head : "unknown";
  } catch {
    return "unknown";
  }
}

export const GET: APIRoute = () =>
  new Response(`${commit()}\n`, { headers: { "Content-Type": "text/plain; charset=utf-8" } });
