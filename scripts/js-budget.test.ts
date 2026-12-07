import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { gzipSync } from "node:zlib";
import { afterAll, describe, expect, it } from "vitest";
import { UMAMI } from "../src/config/site";
import serverStrings from "../src/i18n/ui.server.en.json";
import { JS_BUDGET_DEFAULT_KB, registry, siteRoutes } from "../src/tools/registry";
import {
  type BudgetOptions,
  checkJsBudgets,
  htmlPages,
  measurePage,
  type ToolPage,
} from "./js-budget";

const dirs: string[] = [];
afterAll(() => {
  for (const dir of dirs) rmSync(dir, { recursive: true, force: true });
});

/** A fake dist/ from path → content. */
function site(files: Record<string, string>): string {
  const dist = mkdtempSync(join(tmpdir(), "js-budget-"));
  dirs.push(dist);
  for (const [path, content] of Object.entries(files)) {
    const file = join(dist, path);
    mkdirSync(dirname(file), { recursive: true });
    writeFileSync(file, content);
  }
  return dist;
}

const gz = (text: string): number => gzipSync(Buffer.from(text), { level: 9 }).length;

/** Deterministic, nearly incompressible JS of about `chars` characters (xorshift32). */
function noise(chars: number): string {
  const alphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789_$";
  let x = 2463534242;
  let out = "";
  for (let i = 0; i < chars; i += 1) {
    x ^= x << 13;
    x ^= x >>> 17;
    x ^= x << 5;
    out += alphabet[(x >>> 0) % alphabet.length];
  }
  return `export const n="${out}";`;
}

const island = (component: string, renderer = "/_astro/client.svelte.js", client = "load") =>
  `<astro-island uid="1" component-url="${component}" component-export="default" renderer-url="${renderer}" client="${client}" opts="{&quot;name&quot;:&quot;X&quot;}"></astro-island>`;
const page = (body: string, head = "") =>
  `<!DOCTYPE html><html><head>${head}</head><body>${body}</body></html>`;

const RENDERER = 'import{m as e}from"./client.js";export default e;';
const RUNTIME = 'export const m=()=>"svelte runtime";';
const TOOL: ToolPage = { id: "demo", page: "/demo/" };

function check(dist: string, tools: readonly ToolPage[] = [TOOL], defaultKb = 60) {
  const options: BudgetOptions = { dist, tools, defaultKb };
  return checkJsBudgets(options);
}

function only(dist: string, tools: readonly ToolPage[] = [TOOL]) {
  const { results } = check(dist, tools);
  const result = results.find((r) => r.page === "/demo/");
  if (!result) throw new Error("no result for /demo/");
  return result;
}

describe("checkJsBudgets: what counts", () => {
  it("follows island, renderer and every static import syntax, each file once", () => {
    const files = {
      "demo/index.html": page(island("/_astro/A.js") + island("/_astro/B.js")),
      "_astro/A.js":
        'import{x}from"./shared.js";import"./side.js";import*as ns from"./ns.js";export{y}from"./re.js";export*from"../_astro/star.js";',
      "_astro/B.js": 'import{x}from"./shared.js";',
      "_astro/shared.js": "export const x=1;",
      "_astro/side.js": "console.log(1);",
      "_astro/ns.js": "export const a=1;",
      "_astro/re.js": "export const y=1;",
      "_astro/star.js": "export const z=1;",
      "_astro/client.svelte.js": RENDERER,
      "_astro/client.js": RUNTIME,
    };
    const result = only(site(files));
    expect(result.ok).toBe(true);
    const counted = result.js?.files.map((f) => [f.name, f.kind]);
    expect(counted).toEqual([
      ["/_astro/A.js", "island"],
      ["/_astro/client.svelte.js", "renderer"],
      ["/_astro/B.js", "island"],
      ["/_astro/shared.js", "import"],
      ["/_astro/side.js", "import"],
      ["/_astro/ns.js", "import"],
      ["/_astro/re.js", "import"],
      ["/_astro/star.js", "import"],
      ["/_astro/client.js", "import"],
    ]);
    expect(result.js?.islands).toBe(2);
  });

  it("counts every island whatever its directive", () => {
    const dist = site({
      "demo/index.html": page(
        island("/_astro/A.js") + island("/_astro/Idle.js", "/_astro/client.svelte.js", "idle"),
      ),
      "_astro/A.js": "export default 1;",
      "_astro/Idle.js": "export default 2;",
      "_astro/client.svelte.js": RENDERER,
      "_astro/client.js": RUNTIME,
    });
    expect(only(dist).js?.files.map((f) => f.name)).toContain("/_astro/Idle.js");
  });

  it("leaves out dynamic imports, workers and strings that only look like imports", () => {
    const dist = site({
      "demo/index.html": page(island("/_astro/A.js")),
      "_astro/A.js":
        'const l=()=>import("./lazy.js");new Worker(new URL("./worker.js",import.meta.url));const s="import"===t?"a":"b";Array.from("./x.js");',
      "_astro/lazy.js": "export const big=1;",
      "_astro/worker.js": "self.onmessage=()=>{};",
      "_astro/client.svelte.js": RENDERER,
      "_astro/client.js": RUNTIME,
    });
    const names = only(dist).js?.files.map((f) => f.name);
    expect(names).not.toContain("/_astro/lazy.js");
    expect(names).not.toContain("/_astro/worker.js");
    expect(names).toHaveLength(3);
  });

  it("counts inline scripts, external scripts and modulepreload, not JSON-LD", () => {
    const loader = "(()=>{customElements.define('astro-island',class extends HTMLElement{})})();";
    const dist = site({
      "demo/index.html": page(
        `${island("/_astro/A.js")}<script>${loader}</script><script type="application/ld+json">{"@type":"WebSite"}</script>`,
        '<script type="module" src="/_astro/analytics.js"></script><link rel="modulepreload" href="/_astro/pre.js">',
      ),
      "_astro/A.js": "export default 1;",
      "_astro/analytics.js": "addEventListener('load',()=>{});",
      "_astro/pre.js": "export const p=1;",
      "_astro/client.svelte.js": RENDERER,
      "_astro/client.js": RUNTIME,
    });
    const files = only(dist).js?.files ?? [];
    expect(files.map((f) => [f.name, f.kind])).toEqual([
      ["inline script 1", "inline"],
      ["/_astro/analytics.js", "script"],
      ["/_astro/A.js", "island"],
      ["/_astro/client.svelte.js", "renderer"],
      ["/_astro/pre.js", "modulepreload"],
      ["/_astro/client.js", "import"],
    ]);
    expect(files[0]?.gzip).toBe(gz(loader));
  });

  it("sums each file gzipped on its own at level 9", () => {
    const a = noise(3000);
    const files = {
      "demo/index.html": page(island("/_astro/A.js")),
      "_astro/A.js": a,
      "_astro/client.svelte.js": RENDERER,
      "_astro/client.js": RUNTIME,
    };
    const total = only(site(files)).js?.total;
    expect(total).toBe(gz(a) + gz(RENDERER) + gz(RUNTIME));
    expect(total).not.toBe(gz([a, RENDERER, RUNTIME].join("\n")));
  });

  it("measures pages that aren't tool pages against the default budget", () => {
    const dist = site({
      "index.html": page("", '<script type="module" src="/_astro/analytics.js"></script>'),
      "finance/index.html": page("<p>hub</p>"),
      "_astro/analytics.js": "addEventListener('load',()=>{});",
    });
    const { ok, results } = check(dist, []);
    expect(ok).toBe(true);
    expect(results.map((r) => [r.page, r.tool, r.budgetKb, r.js?.files.length])).toEqual([
      ["/", null, 60, 1],
      ["/finance/", null, 60, 0],
    ]);
  });
});

describe("checkJsBudgets: budgets", () => {
  // About 70 KB gzip of incompressible JS in the island chunk.
  const heavy = () =>
    site({
      "demo/index.html": page(island("/_astro/Heavy.js")),
      "_astro/Heavy.js": noise(94_000),
      "_astro/client.svelte.js": RENDERER,
      "_astro/client.js": RUNTIME,
    });

  it("passes a page within the default budget", () => {
    const dist = site({
      "demo/index.html": page(island("/_astro/A.js")),
      "_astro/A.js": noise(20_000),
      "_astro/client.svelte.js": RENDERER,
      "_astro/client.js": RUNTIME,
    });
    const { ok, report } = check(dist);
    expect(ok).toBe(true);
    expect(report).toMatch(/\/demo\/\s+demo\s+\d+\.\d KB\s+60 KB\s+ok/);
  });

  it("fails an over-budget page and names the page, tool, size, budget and largest files", () => {
    const result = only(heavy());
    const total = result.js?.total ?? 0;
    expect(total).toBeGreaterThan(65 * 1024);
    expect(total).toBeLessThan(80 * 1024);
    expect(result.ok).toBe(false);

    const { ok, report } = check(heavy());
    expect(ok).toBe(false);
    const size = `${(total / 1024).toFixed(1)} KB`;
    expect(report).toContain(
      `FAIL /demo/ (tool demo): ${size} is over its 60 KB budget. Largest files:`,
    );
    expect(report).toMatch(/\d+\.\d KB {2}island {2}\/_astro\/Heavy\.js\n/);
    expect(report).toMatch(/renderer {2}\/_astro\/client\.svelte\.js/);
  });

  it("applies a tool's override and prints its reason", () => {
    const within = check(heavy(), [{ ...TOOL, budget: { kb: 90, reason: "WASM glue" } }]);
    expect(within.ok).toBe(true);
    expect(within.report).toMatch(/90 KB {2}ok \(override: WASM glue\)/);

    const over = check(heavy(), [{ ...TOOL, budget: { kb: 65, reason: "WASM glue" } }]);
    expect(over.ok).toBe(false);
    expect(over.report).toMatch(/is over its 65 KB budget, override: WASM glue\. Largest files:/);
  });

  it("holds a page with no override exactly to the budget in bytes", () => {
    const dist = site({
      "demo/index.html": page(island("/_astro/A.js", "/_astro/A.js")),
      "_astro/A.js": "",
    });
    const atLimit = only(dist).js?.total ?? 0;
    expect(check(dist, [TOOL], atLimit / 1024).ok).toBe(true);
    expect(check(dist, [TOOL], (atLimit - 1) / 1024).ok).toBe(false);
  });
});

describe("checkJsBudgets: guards", () => {
  it("fails a referenced file that is missing", () => {
    const { ok, report } = check(
      site({
        "demo/index.html": page(island("/_astro/A.js")),
        "_astro/A.js": 'import"./gone.js";',
        "_astro/client.svelte.js": RENDERER,
        "_astro/client.js": RUNTIME,
      }),
    );
    expect(ok).toBe(false);
    expect(report).toContain(
      "FAIL /demo/ (tool demo): /_astro/gone.js is referenced but not in dist/",
    );
  });

  it("fails a live tool whose page was not built", () => {
    const { ok, report } = check(site({ "index.html": page("") }));
    expect(ok).toBe(false);
    expect(report).toContain("FAIL /demo/ (tool demo): page is not in dist/");
  });

  it("fails a tool page without an island", () => {
    const { ok, report } = check(site({ "demo/index.html": page("<p>no island</p>") }));
    expect(ok).toBe(false);
    expect(report).toContain("FAIL /demo/ (tool demo): tool page has no astro-island");
  });

  it("fails a third-party script instead of skipping it", () => {
    for (const html of [
      page(island("/_astro/A.js"), '<script src="https://cdn.example.com/x.js"></script>'),
      page(island("/_astro/A.js"), '<script src="//cdn.example.com/x.js"></script>'),
    ]) {
      const { ok, report } = check(
        site({
          "demo/index.html": html,
          "_astro/A.js": "export default 1;",
          "_astro/client.svelte.js": RENDERER,
          "_astro/client.js": RUNTIME,
        }),
      );
      expect(ok).toBe(false);
      expect(report).toMatch(
        /cannot measure third-party script (https:)?\/\/cdn\.example\.com\/x\.js/,
      );
    }
  });

  it("skips the Umami tag by its exact URL, outside the budget accounting", () => {
    const tag = `<script defer src="${UMAMI.src}" data-website-id="${UMAMI.websiteId}"></script>`;
    const dist = site({
      "demo/index.html": page(island("/_astro/A.js"), tag),
      "_astro/A.js": "export default 1;",
      "_astro/client.svelte.js": RENDERER,
      "_astro/client.js": RUNTIME,
    });
    const files = only(dist).js?.files ?? [];
    expect(files.map((f) => f.name)).toEqual([
      "/_astro/A.js",
      "/_astro/client.svelte.js",
      "/_astro/client.js",
    ]);
    const other = page(
      island("/_astro/A.js"),
      '<script src="https://cloud.umami.is/x.js"></script>',
    );
    expect(check(site({ "demo/index.html": other, "_astro/A.js": "export default 1;" })).ok).toBe(
      false,
    );
  });

  it("fails when dist/ does not exist", () => {
    const { ok, report } = check(join(tmpdir(), "js-budget-missing-dist"));
    expect(ok).toBe(false);
    expect(report).toMatch(/not found: run `pnpm build` first/);
  });

  // Tripwire: the default budget is a product requirement. Changing it means changing this test.
  it("uses the default budget of 60 KB", () => {
    expect(JS_BUDGET_DEFAULT_KB).toBe(60);
  });
});

// The real check: `pnpm check:js-budget` (Vitest `--mode js-budget`) after `pnpm build`. Skipped
// in `pnpm test`, which runs before a build.
describe.runIf(import.meta.env.MODE === "js-budget")("dist/ of the real build", () => {
  it("keeps every page within its JS budget", () => {
    const tools = siteRoutes(registry, "en").flatMap((route) =>
      route.kind === "tool"
        ? [{ id: route.tool.id, page: `/${route.slug}/`, budget: route.tool.jsBudget }]
        : [],
    );
    const dist = fileURLToPath(new URL("../dist/", import.meta.url));
    const { ok, report } = checkJsBudgets({ dist, tools, defaultKb: JS_BUDGET_DEFAULT_KB });
    console.log(report);
    expect(ok, report).toBe(true);
  });

  // The server-only dictionary (src/i18n/ui.server.en.json) never reaches a client chunk.
  it("ships no server-only UI string in dist/_astro/", () => {
    const astro = fileURLToPath(new URL("../dist/_astro/", import.meta.url));
    const chunks = readdirSync(astro).filter((name) => name.endsWith(".js"));
    expect(chunks.length).toBeGreaterThan(0);
    const keys = Object.keys(serverStrings);
    expect(keys).toEqual(expect.arrayContaining(["install.title", "share.page"]));
    const leaks = chunks.flatMap((name) => {
      const code = readFileSync(join(astro, name), "utf8");
      return keys.filter((key) => code.includes(`"${key}"`)).map((key) => `${name}: ${key}`);
    });
    expect(leaks).toEqual([]);
  });

  // The CPI dataset is one chunk of its own, reached only through
  // loadCpiDataset()'s dynamic import, and no page loads it with its initial JS.
  it("keeps the CPI dataset's chunk out of every page's initial JS", () => {
    const dist = fileURLToPath(new URL("../dist/", import.meta.url));
    const astro = join(dist, "_astro");
    const chunks = readdirSync(astro)
      .filter((name) => name.endsWith(".js"))
      .filter((name) => {
        const code = readFileSync(join(astro, name), "utf8");
        return code.includes("CUUR0000SA0") && code.includes("schemaVersion");
      });
    expect(chunks).toHaveLength(1);
    const chunk = `/_astro/${chunks[0]}`;
    const pages = htmlPages(dist);
    expect(pages).toContain("/inflation-calculator/");
    const loading = pages.filter((page) =>
      measurePage(dist, page).files.some((file) => file.name === chunk),
    );
    expect(loading).toEqual([]);
  });

  // The same for the tax rates dataset, reached only through loadTaxRates()'s dynamic import.
  // The VAT page seeds its UK rows as server props; the full table is fetched after hydration.
  it("keeps the tax rates dataset's chunk out of every page's initial JS", () => {
    const dist = fileURLToPath(new URL("../dist/", import.meta.url));
    const astro = join(dist, "_astro");
    const chunks = readdirSync(astro)
      .filter((name) => name.endsWith(".js"))
      .filter((name) => {
        const code = readFileSync(join(astro, name), "utf8");
        return code.includes("eu-youreurope") && code.includes("schemaVersion");
      });
    expect(chunks).toHaveLength(1);
    const chunk = `/_astro/${chunks[0]}`;
    const pages = htmlPages(dist);
    expect(pages).toContain("/vat-calculator/");
    const loading = pages.filter((page) =>
      measurePage(dist, page).files.some((file) => file.name === chunk),
    );
    expect(loading).toEqual([]);
  });

  // The same for the UK payroll rules and model, reached only through loadUkTakeHome()'s dynamic
  // import. The take-home pay page seeds the defaults' result as server props.
  it("keeps the UK payroll rules' chunk out of every page's initial JS", () => {
    const dist = fileURLToPath(new URL("../dist/", import.meta.url));
    const astro = join(dist, "_astro");
    const chunks = readdirSync(astro)
      .filter((name) => name.endsWith(".js"))
      .filter((name) => {
        const code = readFileSync(join(astro, name), "utf8");
        return code.includes("gb-employer-rates") && code.includes("studentLoans");
      });
    expect(chunks).toHaveLength(1);
    const chunk = `/_astro/${chunks[0]}`;
    const pages = htmlPages(dist);
    expect(pages).toContain("/uk-take-home-pay-calculator/");
    const loading = pages.filter((page) =>
      measurePage(dist, page).files.some((file) => file.name === chunk),
    );
    expect(loading).toEqual([]);
  });

  // The same for the Australian payroll rules and model, reached only through loadAuTakeHome().
  it("keeps the Australian payroll rules' chunk out of every page's initial JS", () => {
    const dist = fileURLToPath(new URL("../dist/", import.meta.url));
    const astro = join(dist, "_astro");
    const chunks = readdirSync(astro)
      .filter((name) => name.endsWith(".js"))
      .filter((name) => {
        const code = readFileSync(join(astro, name), "utf8");
        return code.includes("au-resident-rates") && code.includes("studyLoans");
      });
    expect(chunks).toHaveLength(1);
    const chunk = `/_astro/${chunks[0]}`;
    const pages = htmlPages(dist);
    expect(pages).toContain("/au-take-home-pay-calculator/");
    const loading = pages.filter((page) =>
      measurePage(dist, page).files.some((file) => file.name === chunk),
    );
    expect(loading).toEqual([]);
  });

  // The held-page list (NOINDEX_PAGES) is server-only. Minifiers keep property names,
  // so this fails if the list goes back into an object a client module imports (i18nConfig).
  it("keeps the held-page list out of client chunks", () => {
    const astro = fileURLToPath(new URL("../dist/_astro/", import.meta.url));
    const found = readdirSync(astro)
      .filter((name) => name.endsWith(".js"))
      .filter((name) => /noindexPages|NOINDEX_PAGES/.test(readFileSync(join(astro, name), "utf8")));
    expect(found).toEqual([]);
  });

  // Arabic dictionaries reach an island as server props, never in a
  // client chunk, so no English page loads Arabic text with its initial JS.
  it("ships no Arabic-script character in the initial JS of an English page", () => {
    const dist = fileURLToPath(new URL("../dist/", import.meta.url));
    const pages = ["/", ...siteRoutes(registry, "en").map((route) => `/${route.slug}/`)];
    // Arabic, Arabic Supplement, Arabic Extended-A, Presentation Forms-A and -B. U+FEFF, the last
    // code point of the Forms-B block, is the byte order mark (Script=Common), not Arabic: Svelte's
    // client runtime and three shared chunks hold it, as on 9c134b7.
    const ranges = ["0600-06FF", "0750-077F", "08A0-08FF", "FB50-FDFF", "FE70-FEFC"];
    const arabic = new RegExp(
      `[${ranges.map((range) => range.replace(/([0-9A-F]{4})/g, "\\u$1")).join("")}]`,
      "gu",
    );
    const found = pages.flatMap((page) => {
      // The inline scripts measurePage counts, in page order: executable, without src.
      const html = readFileSync(join(dist, page, "index.html"), "utf8");
      const inline = [...html.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script\s*>/gi)]
        .filter(
          ([, tag]) => !/\bsrc=/.test(tag ?? "") && !/type="(?!module")[^"]+"/.test(tag ?? ""),
        )
        .map(([, , code]) => code ?? "")
        .filter((code) => code.trim() !== "");
      return measurePage(dist, page).files.flatMap((file) => {
        const index = /^inline script (\d+)$/.exec(file.name)?.[1];
        const code =
          index === undefined
            ? readFileSync(join(dist, file.name), "utf8")
            : (inline[Number(index) - 1] ?? "");
        const chars = [...new Set(code.match(arabic) ?? [])];
        return chars.length > 0 ? [`${page} ${file.name}: ${chars.join("")}`] : [];
      });
    });
    expect(found).toEqual([]);
  });

  // Deferred.svelte imports svelte/server for its server render; none of it, and so none of
  // its node:async_hooks import, may reach a client chunk (astro.config.mjs silences the warning).
  it("ships no node:async_hooks in dist/_astro/", () => {
    const astro = fileURLToPath(new URL("../dist/_astro/", import.meta.url));
    const found = readdirSync(astro)
      .filter((name) => name.endsWith(".js"))
      .filter((name) => readFileSync(join(astro, name), "utf8").includes("async_hooks"));
    expect(found).toEqual([]);
  });
});
