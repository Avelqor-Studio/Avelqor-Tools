// Lighthouse CI on the built site. Run after `pnpm build`; LHCI_SHARD="<i>/<n>" audits one shard of
// the URLs (CI runs three in parallel).
// Uses Playwright's Chromium (no extra browser download), prints for each run its benchmarkIndex,
// metrics, top long tasks and main-thread totals, and the per-URL medians, then asserts the
// budgets in lighthouserc.json and writes manifest.json. On Linux it also logs the cgroup's CPU
// throttling (cpu.stat, read-only) for each run, since a CPU quota stretches main-thread tasks.
import { spawn, spawnSync } from "node:child_process";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import { chromium } from "@playwright/test";

const require = createRequire(import.meta.url);
const lhciCli = join(dirname(require.resolve("@lhci/cli/package.json")), "src", "cli.js");
const outDir = ".lighthouseci";
const chromePath = chromium.executablePath();
const env = { ...process.env, CHROME_PATH: chromePath, WRANGLER_SEND_METRICS: "false" };

function lhci(...args: string[]): number {
  const result = spawnSync(process.execPath, [lhciCli, ...args], { stdio: "inherit", env });
  if (result.error) throw result.error;
  return result.status ?? 1;
}

// cgroup v2 reports throttled_usec, v1 throttled_time (ns). None on Windows or macOS.
const cpuStatPath = [
  "/sys/fs/cgroup/cpu.stat",
  "/sys/fs/cgroup/cpu/cpu.stat",
  "/sys/fs/cgroup/cpu,cpuacct/cpu.stat",
].find((path) => existsSync(path));

interface Throttle {
  periods: number;
  throttled: number;
  ms: number;
}

function readThrottle(): Throttle | null {
  if (!cpuStatPath) return null;
  const stat = new Map(
    readFileSync(cpuStatPath, "utf8")
      .trim()
      .split("\n")
      .map((line) => line.split(" ") as [string, string]),
  );
  const usec = stat.get("throttled_usec");
  const ms =
    usec !== undefined ? Number(usec) / 1e3 : Number(stat.get("throttled_time") ?? 0) / 1e6;
  return {
    periods: Number(stat.get("nr_periods") ?? 0),
    throttled: Number(stat.get("nr_throttled") ?? 0),
    ms,
  };
}

const throttleText = (before: Throttle, after: Throttle) =>
  `throttled ${after.throttled - before.throttled} of ${after.periods - before.periods} periods, ${Math.round(after.ms - before.ms)} ms`;

/**
 * The URLs of shard `spec` ("<index>/<count>", 1-based): every count-th URL from the index-th, so
 * CI can audit the list in parallel jobs and every URL lands in exactly one shard. No spec: all.
 */
function shard(urls: readonly string[], spec: string | undefined): string[] {
  if (spec === undefined || spec === "") return [...urls];
  const match = /^(\d+)\/(\d+)$/.exec(spec);
  const index = Number(match?.[1]);
  const count = Number(match?.[2]);
  if (!match || count < 1 || index < 1 || index > count) {
    throw new Error(`LHCI_SHARD must be "<index>/<count>" with 1 <= index <= count, not "${spec}"`);
  }
  return urls.filter((_, i) => i % count === index - 1);
}

// The URLs of lighthouserc.json whose page is in dist/: a page that isn't live in this release
// (HEIC to JPG in R1) is skipped, not audited as a 404. Passed to lhci as --url,
// which replaces the config's list.
function liveUrls(): string[] {
  const config = JSON.parse(readFileSync("lighthouserc.json", "utf8")) as {
    ci: { collect: { url: string[] } };
  };
  const urls: string[] = [];
  for (const url of shard(config.ci.collect.url, process.env["LHCI_SHARD"])) {
    if (existsSync(join("dist", new URL(url).pathname, "index.html"))) urls.push(url);
    else console.log(`Skipped ${url}: no page in dist/ (not live in this release)`);
  }
  return urls;
}

// Runs `lhci collect` and reads cpu.stat at each "Run #n..." and "done." it prints, so every
// Lighthouse run gets its own throttling delta without changing how lhci runs.
async function collect(perRun: string[]): Promise<number> {
  const urls = liveUrls().map((url) => `--url=${url}`);
  // Without --url, lhci would fall back to every URL of the config.
  if (urls.length === 0) throw new Error("No live URL to audit in this shard");
  const child = spawn(
    process.execPath,
    [lhciCli, "collect", `--chromePath=${chromePath}`, ...urls],
    {
      stdio: ["ignore", "pipe", "inherit"],
      env,
    },
  );
  const exited = new Promise<number>((resolve, reject) => {
    child.once("error", reject);
    child.once("close", (code) => resolve(code ?? 1));
  });
  const marker = /Run #\d+\.\.\.|done\./g;
  let buffer = "";
  let before: Throttle | null = null;
  child.stdout.setEncoding("utf8");
  for await (const chunk of child.stdout) {
    buffer += String(chunk);
    let output = "";
    let consumed = 0;
    for (const match of buffer.matchAll(marker)) {
      const end = match.index + match[0].length;
      output += buffer.slice(consumed, end);
      consumed = end;
      if (match[0] !== "done.") {
        before = readThrottle();
        continue;
      }
      const after = readThrottle();
      if (before && after) {
        perRun.push(throttleText(before, after));
        output += ` cgroup: ${throttleText(before, after)}`;
      }
    }
    // Hold back an unfinished last line (it may hold half a marker); print the rest now.
    const rest = buffer.slice(consumed);
    const cut = rest.lastIndexOf("\n") + 1;
    process.stdout.write(output + rest.slice(0, cut));
    buffer = rest.slice(cut);
  }
  process.stdout.write(buffer);
  return exited;
}

type Item = Record<string, number | string | undefined>;

interface Lhr {
  requestedUrl: string;
  lighthouseVersion: string;
  environment: { benchmarkIndex: number; hostUserAgent: string };
  categories: { performance: { score: number | null } };
  audits: Record<string, { numericValue?: number; details?: { items?: Item[] } }>;
}

function median(values: number[]): number {
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2
    ? (sorted[mid] ?? Number.NaN)
    : ((sorted[mid - 1] ?? 0) + (sorted[mid] ?? 0)) / 2;
}

const ms = (value: unknown) => Math.round(Number(value));
const items = (lhr: Lhr, audit: string) => lhr.audits[audit]?.details?.items ?? [];

// The page itself is "page"; same-origin files by name; third parties by host and path.
function label(url: unknown, lhr: Lhr): string {
  const text = String(url);
  if (text === lhr.requestedUrl) return "page";
  if (!URL.canParse(text)) return text;
  const parsed = new URL(text);
  if (parsed.origin === new URL(lhr.requestedUrl).origin)
    return parsed.pathname.split("/").pop() ?? text;
  return parsed.host + parsed.pathname;
}

// Lighthouse's own values: simulated (mobile, 4× CPU) where its report shows simulated values.
function printDiagnostics(lhr: Lhr): void {
  const observed = items(lhr, "metrics")[0] ?? {};
  console.log(
    `    observed: FCP ${ms(observed["observedFirstContentfulPaint"])} ms, LCP ${ms(observed["observedLargestContentfulPaint"])} ms, load ${ms(observed["observedLoad"])} ms`,
  );
  const longTasks = items(lhr, "long-tasks")
    .toSorted((a, b) => Number(b["duration"]) - Number(a["duration"]))
    .slice(0, 5)
    .map((t) => `${ms(t["duration"])} ms at ${ms(t["startTime"])} ${label(t["url"], lhr)}`);
  console.log(`    long tasks: ${longTasks.join(" | ") || "none"}`);
  const groups = items(lhr, "mainthread-work-breakdown").map(
    (g) => `${g["groupLabel"] ?? g["group"]} ${ms(g["duration"])}`,
  );
  console.log(`    main thread (ms): ${groups.join(", ")}`);
  const bootup = items(lhr, "bootup-time")
    .toSorted((a, b) => Number(b["total"]) - Number(a["total"]))
    .slice(0, 3)
    .map(
      (s) =>
        `${label(s["url"], lhr)} scripting ${ms(s["scripting"])}, parse ${ms(s["scriptParseCompile"])}`,
    );
  console.log(`    bootup (ms): ${bootup.join(" | ") || "none"}`);
}

function printSummary(perRun: string[]): void {
  // lhr-<timestamp>.json sorted by name is the order lhci ran them, the order of perRun.
  const lhrs = readdirSync(outDir)
    .filter((name) => /^lhr-\d+\.json$/.test(name))
    .sort()
    .map((name) => JSON.parse(readFileSync(join(outDir, name), "utf8")) as Lhr);
  const first = lhrs[0];
  if (!first) return;
  console.log(`\nLighthouse ${first.lighthouseVersion}, ${first.environment.hostUserAgent}`);
  const throttleOf = new Map(
    lhrs.map((lhr, i) => [lhr, perRun.length === lhrs.length ? perRun[i] : undefined]),
  );
  const byUrl = Map.groupBy(lhrs, (lhr) => lhr.requestedUrl);
  for (const [url, runs] of byUrl) {
    const rows = runs.map((lhr) => ({
      lhr,
      benchmarkIndex: lhr.environment.benchmarkIndex,
      performance: (lhr.categories.performance.score ?? 0) * 100,
      fcp: lhr.audits["first-contentful-paint"]?.numericValue ?? Number.NaN,
      lcp: lhr.audits["largest-contentful-paint"]?.numericValue ?? Number.NaN,
      tbt: lhr.audits["total-blocking-time"]?.numericValue ?? Number.NaN,
      cls: lhr.audits["cumulative-layout-shift"]?.numericValue ?? Number.NaN,
    }));
    console.log(`\n${url} (${rows.length} runs)`);
    for (const r of rows) {
      console.log(
        `  run: benchmarkIndex ${Math.round(r.benchmarkIndex)}, performance ${Math.round(r.performance)}, FCP ${Math.round(r.fcp)} ms, LCP ${Math.round(r.lcp)} ms, TBT ${Math.round(r.tbt)} ms, CLS ${r.cls.toFixed(3)}`,
      );
      const throttle = throttleOf.get(r.lhr);
      if (throttle) console.log(`    cgroup: ${throttle}`);
      printDiagnostics(r.lhr);
    }
    const m = (key: "benchmarkIndex" | "performance" | "fcp" | "lcp" | "tbt" | "cls") =>
      median(rows.map((r) => r[key]));
    console.log(
      `  median: benchmarkIndex ${Math.round(m("benchmarkIndex"))}, performance ${Math.round(m("performance"))}, FCP ${Math.round(m("fcp"))} ms, LCP ${Math.round(m("lcp"))} ms, TBT ${Math.round(m("tbt"))} ms, CLS ${m("cls").toFixed(3)}`,
    );
  }
  console.log("");
}

console.log(`Chrome: ${chromePath}`);
const cpuMaxPath = cpuStatPath && join(dirname(cpuStatPath), "cpu.max");
const cpuMax =
  cpuMaxPath && existsSync(cpuMaxPath) ? readFileSync(cpuMaxPath, "utf8").trim() : "n/a";
console.log(cpuStatPath ? `cgroup: ${cpuStatPath}, cpu.max ${cpuMax}` : "cgroup: not available");
const perRun: string[] = [];
const collectStart = readThrottle();
const collected = await collect(perRun);
const collectEnd = readThrottle();
if (collectStart && collectEnd) {
  console.log(`cgroup during collect: ${throttleText(collectStart, collectEnd)}`);
}
if (collected !== 0) process.exit(collected);
printSummary(perRun);
const asserted = lhci("assert");
const uploaded = lhci("upload");
process.exit(asserted || uploaded);
