/// <reference types="node" />
import { createHash } from "node:crypto";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

// Image fixtures: every file has a README row whose byte count
// and SHA-256 match, so a regenerated or replaced file cannot slip in unrecorded.
const DIR = "tests/fixtures/images";
const IMAGE = /\.(?:png|jpe?g|webp|heics?|heifs?|hif|avif|gif|bmp|tiff?)$/i;
// Lowercase kebab-case only: `.gitattributes` marks lowercase extensions as binary.
const FILE_NAME =
  /^(?:synthetic|device|heic-fyi|converters)\/[a-z0-9]+(?:-[a-z0-9]+)*\.(?:png|jpg|webp|heic|heif|hif|heics|avif|gif|bmp|tiff)$/;
// Gitignored and used only when present; listed in heic-fyi/README.md instead.
const LOCAL_ONLY = new Set(["heic-fyi/large-48mp-grid.heic"]);
const TOTAL_LIMIT = 25_000_000; // under 25 MB in total
const SYNTHETIC_LIMIT = 1024 * 1024; // leaves the budget to the device captures
// | `synthetic/name.png` | 133,450 | `<sha-256>` | ...
const ROW = /^\|\s*`([^`]+)`\s*\|\s*([\d,]+)\s*\|\s*`([0-9a-f]{64})`\s*\|/gm;

const readme = readFileSync(join(DIR, "README.md"), "utf8");
const rows = new Map(
  [...readme.matchAll(ROW)].map(([, file = "", bytes = "", sha = ""]) => [
    file,
    { bytes: Number(bytes.replaceAll(",", "")), sha },
  ]),
);
const files = readdirSync(DIR, { recursive: true, encoding: "utf8" })
  .map((file) => file.replaceAll("\\", "/"))
  .filter((file) => IMAGE.test(file) && !LOCAL_ONLY.has(file))
  .toSorted();
const size = (file: string): number => statSync(join(DIR, file)).size;

describe("image fixtures", () => {
  it("lists exactly the image files on disk in the README", () => {
    expect(files.length).toBeGreaterThan(0);
    expect([...rows.keys()].toSorted()).toEqual(files);
  });

  it("uses lowercase kebab-case names in synthetic/, device/, heic-fyi/ or converters/", () => {
    for (const file of files) expect(file).toMatch(FILE_NAME);
  });

  it.each(files)("%s matches its README byte count and SHA-256", (file) => {
    const data = readFileSync(join(DIR, file));
    expect(data.length).toBe(rows.get(file)?.bytes);
    expect(createHash("sha256").update(data).digest("hex")).toBe(rows.get(file)?.sha);
  });

  it("stays under 25 MB in total and 1 MiB each for synthetic/ and converters/", () => {
    const total = files.reduce((sum, file) => sum + size(file), 0);
    const synthetic = files
      .filter((file) => file.startsWith("synthetic/"))
      .reduce((sum, file) => sum + size(file), 0);
    expect(total).toBeLessThan(TOTAL_LIMIT);
    expect(synthetic).toBeLessThanOrEqual(SYNTHETIC_LIMIT);
    const converters = files
      .filter((file) => file.startsWith("converters/"))
      .reduce((sum, file) => sum + size(file), 0);
    expect(converters).toBeLessThanOrEqual(SYNTHETIC_LIMIT);
  });
});
