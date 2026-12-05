// CLS measurement for the renamed Plex candidates (not shipped). Run after `pnpm build` and
// `python scripts/fonts/build_plex.py --out <dir>`:
//   node scripts/fonts/plex_cls.ts <dir> [runs]
//
// Every page is loaded twice per run in a fresh Chromium context (mobile, 4x CPU, ~1.6 Mbps and
// 150 ms latency, no cache): once as built and once with the candidate files swapped in by
// request interception. The swap changes nothing in dist/: the HTML's font preload points at the
// candidate Latin file, a stylesheet with the candidate @font-face rules and an unlayered
// `--font-sans` override is linked, and the font requests are answered from <dir>. CLS is the
// largest session window (1 s gap, 5 s cap) of layout-shift entries without recent input, read
// after load, document.fonts.ready and 1.5 s.
//
// Modes per page: as built; the candidates; both again with every font response held 2.5 s,
// which forces a first paint with the fallback faces and a swap after it (the case the metric
// overrides exist for); and a control with the candidates held and the fallback metric overrides
// removed, which shows the measurement detects a swap that shifts layout.
//
// English pages come from the build (wrangler pages dev, the CSP applies). No Arabic page is
// built, so the Arabic fixtures are measured on the dev server (astro dev): their CSS arrives in
// the HTML as in a build, and their scripts (Vite's unbundled dev modules, not production code)
// are blocked, so those numbers describe the font swap of server-rendered markup only.
//
// [set] picks the pages: "built", "dev" or "all" (default).
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { type BrowserContext, chromium, devices } from "@playwright/test";

const [dir, runsArg = "5", set = "all"] = process.argv.slice(2);
if (!dir)
  throw new Error("usage: node scripts/fonts/plex_cls.ts <build_plex output dir> [runs] [set]");
const runs = Number(runsArg);
const BUILT = "http://127.0.0.1:8792";
const DEV = "http://127.0.0.1:4325";
const report = JSON.parse(readFileSync(join(dir, "report.json"), "utf8")) as {
  fontStack: string;
  files: Record<string, { file: string }>;
};
const css = `${readFileSync(join(dir, "fonts.css"), "utf8")}
:root { --font-sans: ${report.fontStack}, var(--avelqor-font); }
`;
const latin = `/fonts/${report.files["latin"]?.file}`;

const PAGES = [
  ...["/", "/tools/", "/exif-remover/", "/image/", "/licenses/"].map((p) => ({
    origin: BUILT,
    path: p,
  })),
  ...["/dev/fixtures/home/ar-12/", "/dev/fixtures/tools/ar-12/", "/dev/fixtures/article/ar/"].map(
    (p) => ({ origin: DEV, path: p }),
  ),
].filter(({ origin }) => set === "all" || (set === "dev") === (origin === DEV));

/** Stops a server with its whole process tree (on Windows `kill()` ends only the shell). */
async function stop(child: import("node:child_process").ChildProcess | undefined) {
  if (!child?.pid) return;
  const { execFileSync } = await import("node:child_process");
  if (process.platform === "win32") {
    try {
      execFileSync("taskkill", ["/pid", String(child.pid), "/T", "/F"], { stdio: "ignore" });
    } catch {}
  } else child.kill();
}

async function serve(command: string, args: string[], url: string) {
  const { spawn } = await import("node:child_process");
  const child = spawn([command, ...args].join(" "), { shell: true, stdio: "ignore" });
  // A cold `astro dev` compiles the fixture on first request: allow 2 minutes.
  for (let i = 0; i < 240; i++) {
    try {
      if ((await fetch(url)).ok) return child;
    } catch {}
    await new Promise((r) => setTimeout(r, 500));
  }
  await stop(child);
  throw new Error(
    `${url} did not start (an \`astro dev\` already running? \`npx astro dev stop\`)`,
  );
}

interface Mode {
  readonly label: string;
  readonly candidate: boolean;
  readonly holdMs: number;
  readonly noOverrides?: boolean;
}

const MODES: readonly Mode[] = [
  { label: "as built", candidate: false, holdMs: 0 },
  { label: "candidate", candidate: true, holdMs: 0 },
  { label: "as built, fonts held 2.5 s", candidate: false, holdMs: 2500 },
  { label: "candidate, fonts held 2.5 s", candidate: true, holdMs: 2500 },
  {
    label: "control: candidate held, no fallback overrides",
    candidate: true,
    holdMs: 2500,
    noOverrides: true,
  },
];

const withoutOverrides = (text: string) =>
  text.replace(
    /^\s*(size-adjust|ascent-override|descent-override|line-gap-override):.*\r?\n/gm,
    "",
  );

async function route(context: BrowserContext, mode: Mode) {
  await context.route("**/*", async (route) => {
    const request = route.request();
    const url = new URL(request.url());
    if (url.origin === DEV && request.resourceType() === "script") return route.abort();
    if (request.resourceType() === "font" && mode.holdMs > 0)
      await new Promise((resolve) => setTimeout(resolve, mode.holdMs));
    if (!mode.candidate) return route.continue();
    if (url.pathname === "/__candidate/fonts.css")
      return route.fulfill({
        contentType: "text/css",
        body: mode.noOverrides ? withoutOverrides(css) : css,
      });
    if (url.pathname.startsWith("/fonts/") && existsSync(join(dir as string, url.pathname)))
      return route.fulfill({
        contentType: "font/woff2",
        body: readFileSync(join(dir as string, url.pathname)),
      });
    if (request.resourceType() !== "document") return route.continue();
    const response = await route.fetch();
    let html = await response.text();
    html = html.replace(
      /<link rel="preload" href="\/fonts\/[^"]*\.woff2"/,
      `<link rel="preload" href="${latin}"`,
    );
    html = html.replace("</head>", '<link rel="stylesheet" href="/__candidate/fonts.css"></head>');
    return route.fulfill({ response, body: html });
  });
}

async function measure(origin: string, path: string, mode: Mode) {
  const browser = await chromium.launch();
  try {
    const context = await browser.newContext({ ...devices["Pixel 7"] });
    await route(context, mode);
    const page = await context.newPage();
    const cdp = await context.newCDPSession(page);
    await cdp.send("Network.enable");
    await cdp.send("Network.setCacheDisabled", { cacheDisabled: true });
    await cdp.send("Network.emulateNetworkConditions", {
      offline: false,
      latency: 150,
      downloadThroughput: (1.6 * 1024 * 1024) / 8,
      uploadThroughput: (750 * 1024) / 8,
    });
    await cdp.send("Emulation.setCPUThrottlingRate", { rate: 4 });
    const fonts: { url: string; bytes: number }[] = [];
    page.on("response", async (response) => {
      if (response.request().resourceType() !== "font") return;
      fonts.push({ url: new URL(response.url()).pathname, bytes: (await response.body()).length });
    });
    await page.addInitScript(() => {
      const w = window as unknown as { __shifts: { value: number; time: number }[] };
      w.__shifts = [];
      new PerformanceObserver((list) => {
        for (const entry of list.getEntries() as unknown as {
          value: number;
          hadRecentInput: boolean;
          startTime: number;
        }[])
          if (!entry.hadRecentInput) w.__shifts.push({ value: entry.value, time: entry.startTime });
      }).observe({ type: "layout-shift", buffered: true });
    });
    await page.goto(`${origin}${path}`, { waitUntil: "load", timeout: 120_000 });
    await page.evaluate(() => document.fonts.ready);
    await page.waitForTimeout(1500);
    const shifts = await page.evaluate(
      () => (window as unknown as { __shifts: { value: number; time: number }[] }).__shifts,
    );
    let cls = 0;
    let window = 0;
    let start = -Infinity;
    let last = -Infinity;
    for (const { value, time } of shifts) {
      if (time - last > 1000 || time - start > 5000) {
        start = time;
        window = 0;
      }
      window += value;
      last = time;
      cls = Math.max(cls, window);
    }
    const families = await page.evaluate(() =>
      [...document.fonts]
        .filter((f) => f.status === "loaded")
        .map((f) => `${f.family} ${f.weight}`),
    );
    return { cls, fonts, families };
  } finally {
    await browser.close();
  }
}

const median = (values: number[]) => {
  const sorted = values.toSorted((a, b) => a - b);
  return sorted[Math.floor(sorted.length / 2)] ?? 0;
};

const needs = (origin: string) => PAGES.some((page) => page.origin === origin);
const wrangler = needs(BUILT)
  ? await serve(
      "npx",
      ["wrangler", "pages", "dev", "dist", "--ip", "127.0.0.1", "--port", "8792"],
      `${BUILT}/`,
    )
  : undefined;
const astro = needs(DEV)
  ? await serve(
      "npx",
      ["astro", "dev", "--host", "127.0.0.1", "--port", "4325"],
      `${DEV}/dev/fixtures/home/ar-12/`,
    )
  : undefined;
try {
  const rows = [];
  for (const { origin, path } of PAGES) {
    for (const mode of MODES) {
      const results = [];
      for (let i = 0; i < runs; i++) results.push(await measure(origin, path, mode));
      const last = results.at(-1);
      rows.push({
        page: origin === DEV ? `${path} (dev server)` : path,
        fonts: mode.label,
        clsMedian: Number(median(results.map((r) => r.cls)).toFixed(4)),
        clsMax: Number(Math.max(...results.map((r) => r.cls)).toFixed(4)),
        fontBytes: last?.fonts.reduce((sum, f) => sum + f.bytes, 0),
        fontFiles: last?.fonts.map((f) => f.url.split("/").pop()),
        loaded: last?.families,
      });
      console.error(JSON.stringify(rows.at(-1)));
    }
  }
  console.log(JSON.stringify(rows, null, 2));
} finally {
  await stop(wrangler);
  await stop(astro);
}
