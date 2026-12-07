// Full unique JS per built page: a report, not a gate. CI does not run it and no threshold
// reads it; the 60 KB figure is a target.
//
// Accounting, each file gzipped on its own at level 9 and counted once per page:
// - initial: exactly what `scripts/js-budget.ts` counts for the budget (inline scripts, external
//   scripts, islands and their renderers, modulepreloads, static imports, transitively);
// - deferred: every further same-origin JS file reachable from those through dynamic
//   `import("…")`, Worker URLs (`new URL("…", import.meta.url)`) and Vite's preload lists
//   (`"_astro/…js"` strings), transitively, with their static imports;
// - full unique = initial + deferred.
// 1 KB = 1024 B, so the 60 KB target is 61,440 B.
//
// Usage: `pnpm report:js` (after `pnpm build`) prints a Markdown table; `--out <file>` also writes it.
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { gzipSize, htmlPages, measurePage, resolvePath, staticImports } from "./js-budget.ts";

export const TARGET_BYTES = 60 * 1024;

/** Specifiers of chunks loaded later: dynamic imports, Worker URLs and preload-list entries. */
export function deferredRefs(code: string): string[] {
  const refs: string[] = [];
  for (const m of code.matchAll(/\bimport\(\s*["'`]([^"'`]+\.js)["'`]\s*\)/g))
    refs.push(m[1] as string);
  for (const m of code.matchAll(/new URL\(\s*["'`]([^"'`]+\.js)["'`]/g)) refs.push(m[1] as string);
  for (const m of code.matchAll(/["'`]\/?(_astro\/[^"'`]+\.js)["'`]/g))
    refs.push(`/${m[1] as string}`);
  return refs.filter((ref) => /^(?:\.{1,2}\/|\/)/.test(ref));
}

export interface FullUnique {
  readonly page: string;
  readonly initial: number;
  readonly deferred: number;
  readonly full: number;
  readonly files: number;
  readonly deferredFiles: readonly string[];
}

export function measureFullUnique(dist: string, page: string): FullUnique {
  const initial = measurePage(dist, page);
  const seen = new Set(initial.files.filter((f) => f.kind !== "inline").map((f) => f.name));
  const queue: string[] = [];
  for (const path of seen) {
    const code = readFileSync(join(dist, ...path.split("/")), "utf8");
    for (const ref of deferredRefs(code)) queue.push(resolvePath(ref, path));
  }
  const deferredFiles: string[] = [];
  let deferred = 0;
  for (let i = 0; i < queue.length; i += 1) {
    const path = queue[i] as string;
    if (seen.has(path)) continue;
    seen.add(path);
    const file = join(dist, ...path.split("/"));
    if (!existsSync(file)) throw new Error(`${path} is referenced but not in dist/`);
    const code = readFileSync(file);
    deferred += gzipSize(code);
    deferredFiles.push(path);
    const text = code.toString("utf8");
    for (const spec of [...staticImports(text), ...deferredRefs(text)]) {
      queue.push(resolvePath(spec, path));
    }
  }
  return {
    page,
    initial: initial.total,
    deferred,
    full: initial.total + deferred,
    files: initial.files.length + deferredFiles.length,
    deferredFiles: deferredFiles.sort(),
  };
}

const fmt = (bytes: number) => bytes.toLocaleString("en-US");

/** The pages accepted over the target, each with the deferred data chunk that takes it over. */
const ACCEPTED = [
  { page: "/inflation-calculator/", chunk: /\/cpi\.[\w-]+\.js$/, data: "CPI", on: "2026-11-23" },
  { page: "/vat-calculator/", chunk: /\/rates\.[\w-]+\.js$/, data: "tax rates", on: "2026-12-04" },
  {
    page: "/uk-take-home-pay-calculator/",
    chunk: /\/uk-loaded\.[\w-]+\.js$/,
    data: "UK payroll rules",
    on: "2026-12-07",
  },
  {
    page: "/au-take-home-pay-calculator/",
    chunk: /\/au-loaded\.[\w-]+\.js$/,
    data: "Australian payroll rules",
    on: "2026-12-07",
  },
] as const;

const percentOfTarget = (bytes: number) => `${((bytes / TARGET_BYTES) * 100).toFixed(1)}%`;

/**
 * The note on pages accepted over the target, written under the table so a regenerated report
 * keeps it. Its figures come from the measured rows, so they never go stale; a page whose row or
 * data chunk is not in the build gets no note.
 */
export function acceptedNote(dist: string, rows: readonly FullUnique[]): string[] {
  return ACCEPTED.flatMap((accepted) => {
    const row = rows.find((r) => r.page === accepted.page);
    const chunk = row?.deferredFiles.find((file) => accepted.chunk.test(file));
    if (!row || !chunk) return [];
    const data = gzipSize(readFileSync(join(dist, ...chunk.split("/"))));
    const without = row.full - data;
    return [
      "",
      `Accepted exception: \`${row.page}\` is ${fmt(row.full)} B, ${percentOfTarget(row.full)} of the ${fmt(TARGET_BYTES)} B target.`,
      `Its ${accepted.data} data chunk is ${fmt(data)} B gzip; without it the page is ${fmt(without)} B (${percentOfTarget(without)}).`,
      "The chunk is fetched after hydration and is never in the initial JS (`scripts/js-budget.test.ts`).",
      `Accepted on ${accepted.on} because the chunk is data, not code.`,
    ];
  });
}

export function reportMarkdown(dist: string): string {
  const rows = htmlPages(dist).map((page) => measureFullUnique(dist, page));
  const lines = [
    "# Full unique JS per page",
    "",
    "Generated by `pnpm report:js` (`scripts/js-full-unique.ts`) from `dist/`. A report, not a gate:",
    "CI does not run it. gzip -9 per file, each file once per page, inline scripts included;",
    "deferred = dynamic imports, Worker URLs and preload lists. Target 60 KB = 61,440 B.",
    "",
    "| Page | Initial (budget accounting) | Deferred | Full unique | Of 61,440 B | Files |",
    "|---|---|---|---|---|---|",
    ...rows.map(
      (r) =>
        `| \`${r.page}\` | ${fmt(r.initial)} B | ${fmt(r.deferred)} B | ${fmt(r.full)} B | ${percentOfTarget(r.full)} | ${r.files} |`,
    ),
    ...acceptedNote(dist, rows),
  ];
  const deferred = rows.filter((r) => r.deferredFiles.length > 0);
  if (deferred.length > 0) {
    lines.push("", "Deferred files:");
    for (const r of deferred)
      lines.push(`- \`${r.page}\`: ${r.deferredFiles.map((f) => `\`${f}\``).join(", ")}`);
  }
  return `${lines.join("\n")}\n`;
}

if (import.meta.main) {
  const out = process.argv.indexOf("--out");
  const markdown = reportMarkdown("dist");
  process.stdout.write(markdown);
  if (out !== -1) {
    const file = process.argv[out + 1];
    if (!file) throw new Error("--out needs a file");
    writeFileSync(file, markdown);
  }
}
