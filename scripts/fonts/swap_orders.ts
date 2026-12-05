// Font-swap CLS by release order (diagnostic, not a gate). Run after `pnpm build` with the built
// site served as the e2e tests serve it (wrangler pages dev dist on https://127.0.0.1:8788):
//   pnpm fonts:swap-orders [reps] [path ...]   (default: 3 /ar/business/)
// In Git Bash, set MSYS_NO_PATHCONV=1, or it rewrites the paths into Windows ones.
//
// The Latin file and Avelqor Arabic 400 are held separately and released in every order: Latin
// first, Arabic first (each with a 20 ms and a 500 ms gap) and both at once. Arabic 600 is released
// with Arabic 400. Each case runs `reps` times in a fresh context of full Chromium (as
// tests/e2e/font-swap.spec.ts measures), desktop and mobile. CLS is the sum of layout-shift entries
// without recent input, as the spec counts it, from navigation to 300 ms after both files have
// loaded (the spec reads two frames after them).
//
// Mobile caveat: Playwright's device emulation resizes the viewport about 200-250 ms after
// navigation, and Chromium flags every layout shift in the 500 ms after a resize as
// hadRecentInput, so a swap that lands in that window is not counted (as CLS would not count it).
// "excluded" reports those entries' sum, so a masked shift is still visible. The Arabic file
// released 500 ms after the Latin file lands outside the window.
import { chromium, devices } from "@playwright/test";

const [repsArg = "3", ...pathArgs] = process.argv.slice(2);
const reps = Number(repsArg);
const paths = pathArgs.length > 0 ? pathArgs : ["/ar/business/"];
const origin = "https://127.0.0.1:8788";

type Kind = "latin" | "ar400" | "ar600";
const kindOf = (url: string): Kind | undefined =>
  url.includes("avelqor-sans-latin")
    ? "latin"
    : url.includes("avelqor-arabic-400")
      ? "ar400"
      : url.includes("avelqor-arabic-600")
        ? "ar600"
        : undefined;

interface Case {
  name: string;
  first: "latin" | "arabic";
  gap: number;
}
const cases: Case[] = [
  { name: "both at once", first: "latin", gap: 0 },
  { name: "latin, 20 ms, arabic", first: "latin", gap: 20 },
  { name: "latin, 500 ms, arabic", first: "latin", gap: 500 },
  { name: "arabic, 20 ms, latin", first: "arabic", gap: 20 },
  { name: "arabic, 500 ms, latin", first: "arabic", gap: 500 },
];

interface Recorded {
  cls: number;
  excluded: number;
  shifts: { value: number; t: number; nodes: string[]; rects: string[] }[];
}

const browser = await chromium.launch({ channel: "chromium" });
const rows: { path: string; device: string; case: string; cls: number[]; detail: string[] }[] = [];

for (const path of paths) {
  for (const [device, descriptor] of [
    ["desktop", devices["Desktop Chrome"]],
    ["mobile", devices["Pixel 7"]],
  ] as const) {
    for (const c of cases) {
      const row = { path, device, case: c.name, cls: [] as number[], detail: [] as string[] };
      for (let rep = 0; rep < reps; rep++) {
        const context = await browser.newContext({ ...descriptor, ignoreHTTPSErrors: true });
        const page = await context.newPage();
        await page.addInitScript(() => {
          const store: Recorded = { cls: 0, excluded: 0, shifts: [] };
          (window as unknown as { recorded: Recorded }).recorded = store;
          const name = (n: Node | null) => {
            const el = n instanceof Element ? n : (n?.parentElement ?? null);
            return el ? el.tagName.toLowerCase() + (el.className ? `.${el.className}` : "") : "?";
          };
          new PerformanceObserver((list) => {
            for (const e of list.getEntries() as (PerformanceEntry & {
              value: number;
              hadRecentInput: boolean;
              sources: { node: Node | null; previousRect: DOMRect; currentRect: DOMRect }[];
            })[]) {
              if (e.hadRecentInput) {
                store.excluded += e.value;
                continue;
              }
              store.cls += e.value;
              store.shifts.push({
                value: e.value,
                t: e.startTime,
                nodes: e.sources.map((s) => name(s.node)),
                rects: e.sources.map(
                  (s) =>
                    `${s.previousRect.x.toFixed(3)},${s.previousRect.y.toFixed(3)} ${s.previousRect.width.toFixed(3)}x${s.previousRect.height.toFixed(3)} -> ${s.currentRect.x.toFixed(3)},${s.currentRect.y.toFixed(3)} ${s.currentRect.width.toFixed(3)}x${s.currentRect.height.toFixed(3)}`,
                ),
              });
            }
          }).observe({ type: "layout-shift", buffered: true });
        });
        const gates = new Map<Kind, () => void>();
        const held = new Map<Kind, Promise<void>>();
        for (const kind of ["latin", "ar400", "ar600"] as const)
          held.set(kind, new Promise<void>((resolve) => gates.set(kind, resolve)));
        await page.route("**/fonts/*.woff2", async (route) => {
          const kind = kindOf(route.request().url());
          if (kind) await held.get(kind);
          await route.continue();
        });
        await page.goto(origin + path, { waitUntil: "domcontentloaded" });
        await page.evaluate(
          () => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))),
        );
        if (await page.evaluate(() => document.fonts.check('16px "Avelqor Sans"')))
          throw new Error("the Latin face loaded before its release");
        const released = await page.evaluate(() => performance.now());
        const releaseArabic = () => {
          gates.get("ar400")?.();
          gates.get("ar600")?.();
        };
        const releaseLatin = () => gates.get("latin")?.();
        const [a, b] =
          c.first === "latin" ? [releaseLatin, releaseArabic] : [releaseArabic, releaseLatin];
        a();
        if (c.gap > 0) await new Promise((r) => setTimeout(r, c.gap));
        b();
        await page.waitForFunction(() =>
          ["Avelqor Sans", "Avelqor Arabic"].every((family) =>
            [...document.fonts].some((f) => f.family === family && f.status === "loaded"),
          ),
        );
        await page.evaluate(() => document.fonts.ready);
        await page.evaluate(
          () => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))),
        );
        // Layout-shift entries reach the observer in a later task: let them arrive.
        await page.waitForTimeout(300);
        const result = await page.evaluate(
          () => (window as unknown as { recorded: Recorded }).recorded,
        );
        row.cls.push(result.cls);
        const shifts = result.shifts
          .map(
            (s) =>
              `${s.value.toFixed(6)}@${(s.t - released).toFixed(0)} [${s.nodes.join(", ")}] ${s.rects.join(" | ")}`,
          )
          .join("; ");
        row.detail.push(
          `cls ${result.cls.toFixed(6)} excluded ${result.excluded.toFixed(6)} shifts: ${shifts || "none"}`,
        );
        await context.close();
      }
      rows.push(row);
      console.log(
        `${path} ${device} ${c.name}: max ${Math.max(...row.cls).toFixed(6)} (${row.cls.map((v) => v.toFixed(6)).join(", ")})`,
      );
      for (const d of row.detail) console.log(`    ${d}`);
    }
  }
}
await browser.close();

const worst = rows.reduce((w, r) => (Math.max(...r.cls) > Math.max(...w.cls) ? r : w));
console.log(
  `\nworst: ${worst.path} ${worst.device} "${worst.case}" ${Math.max(...worst.cls).toFixed(6)}`,
);
