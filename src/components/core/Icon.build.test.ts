// Builds the fixture site in tests/fixtures/icon/ (about 6 s) to check what Icon ships.
// Kept apart from Icon.test.ts so it can move to a separate build check if the suite gets slow.
import { execFileSync } from "node:child_process";
import { mkdtempSync, readdirSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, posix } from "node:path";
import { fileURLToPath } from "node:url";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

const repo = fileURLToPath(new URL("../../../", import.meta.url));
const root = join(repo, "tests/fixtures/icon");
const CHECK = "M20 6 9 17l-5-5";
// Path data of icons the fixture does not use; `lucide` is imported via its barrel.
const UNUSED = ["M18 6 6 18", "M5 12h14"];

let tmp: string;
let out: string;
const read = (path: string): string => readFileSync(join(out, path), "utf8");

/** Every JS file a page loads: script/island URLs in the HTML plus their static imports. */
function clientJs(html: string): string {
  const queue = [...html.matchAll(/(?:src|component-url|renderer-url)="(\/[^"]+\.js)"/g)].map(
    (m) => m[1] as string,
  );
  const seen = new Map<string, string>();
  while (queue.length > 0) {
    const url = queue.pop() as string;
    if (seen.has(url)) continue;
    const code = read(url);
    seen.set(url, code);
    for (const m of code.matchAll(/(?:from|import)\s*["'](\.\/[^"']+\.js)["']/g)) {
      queue.push(posix.join(posix.dirname(url), m[1] as string));
    }
  }
  return [...seen.values()].join("\n");
}

function allFiles(dir: string): string[] {
  return readdirSync(dir, { recursive: true, withFileTypes: true })
    .filter((entry) => entry.isFile())
    .map((entry) => join(entry.parentPath, entry.name));
}

describe("Icon build output", () => {
  beforeAll(async () => {
    tmp = mkdtempSync(join(tmpdir(), "icon-fixture-"));
    out = join(tmp, "dist");
    // A child process: under getViteConfig, Vitest resolves `astro` to a client stub.
    const options = { root, outDir: out, cacheDir: join(tmp, "cache"), logLevel: "error" };
    execFileSync(
      process.execPath,
      [
        "--input-type=module",
        "-e",
        'import { build } from "astro"; await build(JSON.parse(process.env.OPTIONS));',
      ],
      { cwd: repo, env: { ...process.env, OPTIONS: JSON.stringify(options) }, stdio: "inherit" },
    );
  }, 120_000);

  afterAll(() => {
    if (tmp) rmSync(tmp, { recursive: true, force: true });
  });

  it("ships zero client JS when used in .astro", () => {
    const html = read("index.html");
    expect(html).toContain(CHECK);
    expect(html).toContain('aria-label="Done"');
    expect(html).not.toContain("<script");
    expect(html).not.toContain("astro-island");
    expect(clientJs(html)).toBe("");
  });

  it("bundles only the used icon inside an island", () => {
    const html = read("island/index.html");
    const js = clientJs(html);
    expect(html).toContain("astro-island");
    expect(js).toContain(CHECK);
    for (const path of UNUSED) expect(js).not.toContain(path);
  });

  it("emits no other icon's path data anywhere", () => {
    for (const file of allFiles(out)) {
      const text = readFileSync(file, "utf8");
      for (const path of UNUSED) expect(text, file).not.toContain(path);
    }
  });
});
