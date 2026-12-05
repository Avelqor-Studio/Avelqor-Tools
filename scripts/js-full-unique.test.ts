import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { gzipSync } from "node:zlib";
import { afterEach, describe, expect, it } from "vitest";
import {
  acceptedNote,
  deferredRefs,
  measureFullUnique,
  reportMarkdown,
  TARGET_BYTES,
} from "./js-full-unique.ts";

const gz = (text: string) => gzipSync(Buffer.from(text), { level: 9 }).length;
let dist = "";

function build(files: Record<string, string>): string {
  dist = mkdtempSync(join(tmpdir(), "js-full-"));
  for (const [path, body] of Object.entries(files)) {
    mkdirSync(dirname(join(dist, path)), { recursive: true });
    writeFileSync(join(dist, path), body);
  }
  return dist;
}

afterEach(() => {
  if (dist) rmSync(dist, { recursive: true, force: true });
});

const INLINE = "document.documentElement.dataset.x='1'";
const A = 'import{s}from"./shared.js";import("./lazy.js");export default s;';
const SHARED = "export const s=1;";
const LAZY = 'import{s}from"./shared.js";new Worker(new URL(`/_astro/worker.js`,import.meta.url));';
const WORKER = 'import"./dep.js";self.onmessage=()=>{};';
const DEP = "export const d=2;";

describe("full unique JS (report, not a gate)", () => {
  it("counts inline, initial, dynamic and Worker chunks once per page", () => {
    build({
      "index.html": `<script>${INLINE}</script><script type="application/json">{"data":1}</script><astro-island component-url="/_astro/A.js"></astro-island>`,
      "_astro/A.js": A,
      "_astro/shared.js": SHARED,
      "_astro/lazy.js": LAZY,
      "_astro/worker.js": WORKER,
      "_astro/dep.js": DEP,
    });
    const r = measureFullUnique(dist, "/");
    expect(r.initial).toBe(gz(INLINE) + gz(A) + gz(SHARED));
    expect(r.deferred).toBe(gz(LAZY) + gz(WORKER) + gz(DEP));
    expect(r.full).toBe(r.initial + r.deferred);
    expect(r.deferredFiles).toEqual(["/_astro/dep.js", "/_astro/lazy.js", "/_astro/worker.js"]);
    expect(r.files).toBe(6);
  });

  it("finds dynamic imports, Worker URLs and preload-list entries", () => {
    expect(
      deferredRefs(
        'import("./a.js");new URL(`/_astro/w.js`,import.meta.url);const m=["_astro/p.js"];import("https://x/y.js")',
      ),
    ).toEqual(["./a.js", "/_astro/w.js", "/_astro/w.js", "/_astro/p.js"]);
  });

  it("states the 60 KB target in bytes (1 KB = 1024 B)", () => {
    expect(TARGET_BYTES).toBe(61_440);
    build({ "index.html": `<script>${INLINE}</script>` });
    expect(reportMarkdown(dist)).toContain("| `/` |");
  });

  it("derives the accepted exception's figures from the measured page", () => {
    const island = 'import("./cpi.abc123.js");export default 1;';
    const data = `export default ${JSON.stringify({ values: Array.from({ length: 50 }, (_, i) => i * 1.5) })};`;
    build({
      "inflation-calculator/index.html":
        '<astro-island component-url="/_astro/I.js"></astro-island>',
      "_astro/I.js": island,
      "_astro/cpi.abc123.js": data,
    });
    const rows = [measureFullUnique(dist, "/inflation-calculator/")];
    const full = gz(island) + gz(data);
    const note = acceptedNote(dist, rows).join("\n");
    expect(note).toContain(
      `is ${full.toLocaleString("en-US")} B, ${((full / TARGET_BYTES) * 100).toFixed(1)}% of`,
    );
    expect(note).toContain(`CPI data chunk is ${gz(data).toLocaleString("en-US")} B gzip`);
    expect(note).toContain(`without it the page is ${gz(island).toLocaleString("en-US")} B`);
    expect(note).toContain("2026-11-23");
    expect(note).not.toContain("63,006");
    expect(reportMarkdown(dist)).toContain(note);
    // Without the page or its chunk there is no note.
    expect(acceptedNote(dist, [])).toEqual([]);
  });

  it("notes each accepted page with its own data chunk and date, in order", () => {
    const cpi = `export default ${JSON.stringify({ cpi: Array.from({ length: 40 }, (_, i) => i) })};`;
    const rates = `export default ${JSON.stringify({ rates: Array.from({ length: 60 }, (_, i) => i / 4) })};`;
    build({
      "inflation-calculator/index.html":
        '<astro-island component-url="/_astro/I.js"></astro-island>',
      "vat-calculator/index.html": '<astro-island component-url="/_astro/V.js"></astro-island>',
      "_astro/I.js": 'import("./cpi.abc123.js");export default 1;',
      "_astro/V.js": 'import("./rates.def456.js");export default 2;',
      "_astro/cpi.abc123.js": cpi,
      "_astro/rates.def456.js": rates,
    });
    const rows = ["/inflation-calculator/", "/vat-calculator/"].map((page) =>
      measureFullUnique(dist, page),
    );
    const note = acceptedNote(dist, rows).join("\n");
    const vat = note.slice(note.indexOf("`/vat-calculator/`"));
    expect(note.indexOf("`/inflation-calculator/`")).toBeLessThan(
      note.indexOf("`/vat-calculator/`"),
    );
    expect(note).toContain(`CPI data chunk is ${gz(cpi).toLocaleString("en-US")} B gzip`);
    expect(vat).toContain(`tax rates data chunk is ${gz(rates).toLocaleString("en-US")} B gzip`);
    expect(vat).toContain("Accepted on 2026-12-04");
    expect(vat).not.toContain("2026-11-23");
    // One accepted page alone keeps only its own note.
    expect(acceptedNote(dist, rows.slice(1)).join("\n")).not.toContain("inflation");
  });
});
