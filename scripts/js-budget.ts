// Initial JS per page, measured from the built site in dist/ the way a browser loads
// it: every island's component and renderer, every external script and modulepreload, their
// static imports (transitively, each file once per page) and inline scripts. Dynamic imports and
// workers load on first use and are not counted. Each file is gzipped on its own at
// level 9 and the sizes are summed; 1 KB = 1024 B. The Umami tag (production builds
// with SITE_LIVE=true) is an external defer script, outside the island + shared runtime that
// the budget counts, like the Cloudflare beacon; it is skipped by its exact URL.
// Run by `pnpm check:js-budget` through scripts/js-budget.test.ts, which reads the tool pages and
// budgets from the registry.
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join, relative, sep } from "node:path";
import { gzipSync } from "node:zlib";
import { UMAMI } from "../src/config/site.ts";

const KB = 1024;
const GZIP_LEVEL = 9;
const TOP_FILES = 5;
const ORIGIN = "https://dist.invalid";
// Script types a browser executes; anything else (JSON-LD, import maps) is data.
const JS_TYPES = new Set(["", "module", "text/javascript", "application/javascript"]);

type JsKind = "island" | "renderer" | "script" | "modulepreload" | "import" | "inline";

interface JsFile {
  readonly name: string;
  readonly kind: JsKind;
  readonly gzip: number;
}

interface PageJs {
  readonly files: readonly JsFile[];
  readonly islands: number;
  /** Sum of the files' gzip sizes in bytes. */
  readonly total: number;
}

/** A live tool's page, from the registry. */
export interface ToolPage {
  readonly id: string;
  /** Path of the page, e.g. `/compound-interest/`. */
  readonly page: string;
  readonly budget?: { readonly kb: number; readonly reason: string } | undefined;
}

export interface BudgetOptions {
  readonly dist: string;
  readonly tools: readonly ToolPage[];
  /** Budget of every page without an override, in KB. */
  readonly defaultKb: number;
}

interface PageResult {
  readonly page: string;
  readonly tool: string | null;
  readonly budgetKb: number;
  readonly reason: string | null;
  readonly js: PageJs | null;
  readonly error: string | null;
  readonly ok: boolean;
}

export interface BudgetReport {
  readonly ok: boolean;
  readonly results: readonly PageResult[];
  readonly report: string;
}

export const gzipSize = (data: Buffer): number => gzipSync(data, { level: GZIP_LEVEL }).length;
const kb = (bytes: number): string => `${(bytes / KB).toFixed(1)} KB`;

const decode = (value: string): string =>
  value.replaceAll("&quot;", '"').replaceAll("&#39;", "'").replaceAll("&amp;", "&");

function attr(tag: string, name: string): string | null {
  const match = new RegExp(`\\s${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)'|([^\\s"'>]+))`, "i").exec(
    tag,
  );
  if (!match) return null;
  return decode(match[1] ?? match[2] ?? match[3] ?? "");
}

/** Every HTML page in dist/ as its URL path: `index.html` → `/`, `a/index.html` → `/a/`. */
export function htmlPages(dist: string): string[] {
  return readdirSync(dist, { recursive: true, withFileTypes: true })
    .filter((entry) => entry.isFile() && entry.name.endsWith(".html"))
    .map((entry) => {
      const path = relative(dist, join(entry.parentPath, entry.name)).split(sep).join("/");
      return `/${path.replace(/(^|\/)index\.html$/, "$1")}`;
    })
    .sort();
}

const pageFile = (dist: string, page: string): string =>
  join(dist, ...`${page.endsWith("/") ? `${page}index.html` : page}`.split("/"));

/** Same-origin path of a reference, or an error for anything a browser would fetch elsewhere. */
export function resolvePath(ref: string, base: string): string {
  const url = new URL(ref, `${ORIGIN}${base}`);
  if (url.origin !== ORIGIN) throw new Error(`cannot measure third-party script ${ref}`);
  return decodeURIComponent(url.pathname);
}

/** Relative or root-relative specifiers of static `import`/`export … from` statements. */
export function staticImports(code: string): string[] {
  const specs: string[] = [];
  for (const m of code.matchAll(/\b(?:from|import)\s*["']([^"']+)["']/g)) {
    const spec = m[1] as string;
    if (/^(?:\.{1,2}\/|\/|https?:)/i.test(spec)) specs.push(spec);
  }
  return specs;
}

export function measurePage(dist: string, page: string): PageJs {
  const html = readFileSync(pageFile(dist, page), "utf8");
  const queue: { path: string; kind: JsKind }[] = [];
  const files: JsFile[] = [];
  let inline = 0;

  for (const m of html.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script\s*>/gi)) {
    const tag = m[1] as string;
    const type = (attr(tag, "type") ?? "").trim().toLowerCase();
    if (!JS_TYPES.has(type)) continue;
    const src = attr(tag, "src");
    if (src === UMAMI.src) continue;
    if (src !== null) {
      queue.push({ path: resolvePath(src, page), kind: "script" });
    } else if ((m[2] as string).trim() !== "") {
      inline += 1;
      files.push({
        name: `inline script ${inline}`,
        kind: "inline",
        gzip: gzipSize(Buffer.from(m[2] as string)),
      });
    }
  }
  // Script bodies are code, not markup: islands and links are looked up outside them.
  const markup = html.replace(/<script\b[^>]*>[\s\S]*?<\/script\s*>/gi, "");
  let islands = 0;
  for (const m of markup.matchAll(/<astro-island\b[^>]*>/gi)) {
    islands += 1;
    const component = attr(m[0], "component-url");
    const renderer = attr(m[0], "renderer-url");
    if (component) queue.push({ path: resolvePath(component, page), kind: "island" });
    if (renderer) queue.push({ path: resolvePath(renderer, page), kind: "renderer" });
  }
  for (const m of markup.matchAll(/<link\b[^>]*>/gi)) {
    const rel = (attr(m[0], "rel") ?? "").toLowerCase().split(/\s+/);
    const href = attr(m[0], "href");
    if (rel.includes("modulepreload") && href) {
      queue.push({ path: resolvePath(href, page), kind: "modulepreload" });
    }
  }

  // Breadth first, so a file loaded directly keeps its own kind even when also imported.
  const seen = new Set<string>();
  for (let i = 0; i < queue.length; i += 1) {
    const { path, kind } = queue[i] as { path: string; kind: JsKind };
    if (seen.has(path)) continue;
    seen.add(path);
    const file = join(dist, ...path.split("/"));
    if (!existsSync(file)) throw new Error(`${path} is referenced but not in dist/`);
    const code = readFileSync(file);
    files.push({ name: path, kind, gzip: gzipSize(code) });
    for (const spec of staticImports(code.toString("utf8"))) {
      queue.push({ path: resolvePath(spec, path), kind: "import" });
    }
  }

  return { files, islands, total: files.reduce((sum, file) => sum + file.gzip, 0) };
}

function formatReport(results: readonly PageResult[], tools: number): string {
  const lines = [
    "JS budget: initial JS per page, each file gzip -9, 1 KB = 1024 B",
    tools === 0
      ? "0 live tools: no tool page to check yet; other pages use the default budget."
      : `${tools} live tool${tools === 1 ? "" : "s"}`,
  ];
  const width = Math.max(4, ...results.map((r) => r.page.length));
  const toolWidth = Math.max(4, ...results.map((r) => (r.tool ?? "-").length));
  lines.push(
    `  ${"page".padEnd(width)}  ${"tool".padEnd(toolWidth)}  ${"size".padStart(9)}  budget`,
  );
  for (const r of results) {
    const size = r.js ? kb(r.js.total) : "-";
    const status = r.ok ? "ok" : "FAIL";
    const override = r.reason ? ` (override: ${r.reason})` : "";
    lines.push(
      `  ${r.page.padEnd(width)}  ${(r.tool ?? "-").padEnd(toolWidth)}  ${size.padStart(9)}  ${r.budgetKb} KB  ${status}${override}`,
    );
  }
  for (const r of results.filter((result) => !result.ok)) {
    const what = r.tool ? `${r.page} (tool ${r.tool})` : r.page;
    if (r.error || !r.js) {
      lines.push(`FAIL ${what}: ${r.error}`);
      continue;
    }
    const override = r.reason ? `, override: ${r.reason}` : "";
    lines.push(
      `FAIL ${what}: ${kb(r.js.total)} is over its ${r.budgetKb} KB budget${override}. Largest files:`,
    );
    const top = [...r.js.files].sort((a, b) => b.gzip - a.gzip).slice(0, TOP_FILES);
    for (const file of top)
      lines.push(`  ${kb(file.gzip).padStart(9)}  ${file.kind}  ${file.name}`);
  }
  return lines.join("\n");
}

/** Measures every page in `dist` against its budget; tool pages must exist and hold an island. */
export function checkJsBudgets({ dist, tools, defaultKb }: BudgetOptions): BudgetReport {
  if (!existsSync(dist)) {
    const error = `${dist} not found: run \`pnpm build\` first`;
    return { ok: false, results: [], report: `FAIL ${error}` };
  }
  const byPage = new Map(tools.map((tool) => [tool.page, tool]));
  const pages = [...new Set([...htmlPages(dist), ...byPage.keys()])].sort();

  const results = pages.map((page): PageResult => {
    const tool = byPage.get(page);
    const base = {
      page,
      tool: tool?.id ?? null,
      budgetKb: tool?.budget?.kb ?? defaultKb,
      reason: tool?.budget?.reason ?? null,
    };
    const fail = (error: string): PageResult => ({ ...base, js: null, error, ok: false });
    if (!existsSync(pageFile(dist, page))) return fail("page is not in dist/");
    let js: PageJs;
    try {
      js = measurePage(dist, page);
    } catch (error) {
      return fail(error instanceof Error ? error.message : String(error));
    }
    if (tool && js.islands === 0) {
      // A tool page always hydrates its island. None found means the markup
      // changed, and the measurement would pass on nothing.
      return { ...base, js, error: "tool page has no astro-island", ok: false };
    }
    return { ...base, js, error: null, ok: js.total <= base.budgetKb * KB };
  });

  return {
    ok: results.every((result) => result.ok),
    results,
    report: formatReport(results, tools.length),
  };
}
