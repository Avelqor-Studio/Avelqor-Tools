/// <reference types="node" />
import { createHash } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import { afterEach, describe, expect, it, vi } from "vitest";
import { matchesAccept } from "../../components/core/dropzone";
import { outputNames } from "../../lib/files/names";
import { isHeic } from "../../lib/image/metadata/strip";
import { ascii, concat } from "../../lib/image/metadata/test-builders";
import { cleanBytes, HEAD_BYTES, readInput, scanBytes } from "./pipeline";
import { ACCEPT } from "./state";

// heic.fyi sample pack (tests/fixtures/images/heic-fyi/README.md): real libheif files run
// through the EXIF remover's Worker path. HEIC is refused by design; what matters is
// that each file reaches the content check, gets the right code, and that a refused file is
// never read past its first HEAD_BYTES.
const DIR = "tests/fixtures/images/heic-fyi/";
const path = (name: string) => `${DIR}${name}`;
const load = (name: string) => new Uint8Array(readFileSync(path(name)));
// | `name.heic` | 191,464 | `<sha-256>` | ...
const ROW = /^\|\s*`([^`]+)`\s*\|\s*([\d,]+)\s*\|\s*`([0-9a-f]{64})`\s*\|/gm;
const rows = new Map(
  [...readFileSync(path("README.md"), "utf8").matchAll(ROW)].map(([, f = "", n = "", sha = ""]) => [
    f,
    { bytes: Number(n.replaceAll(",", "")), sha },
  ]),
);
const sha256 = (data: Uint8Array) => createHash("sha256").update(data).digest("hex");

/** A File whose whole-file read rejects: only reads of a slice can succeed. */
function headOnlyFile(
  data: Uint8Array<ArrayBuffer>,
  name: string,
): { file: File; full: () => number } {
  const file = new File([data], name);
  const spy = vi.spyOn(file, "arrayBuffer").mockRejectedValue(new Error("full read"));
  return { file, full: () => spy.mock.calls.length };
}

const CASES = [
  ["exif-gps-date.heic", "heic"],
  ["generic-mif1-brand.heif", "heic"],
  ["camera-style-10bit-422.hif", "heic"],
  ["image-sequence.heics", "heic"],
  ["heic-with-jpg-extension.jpg", "heic"],
  ["av1-image.avif", "unsupported-format"],
] as const;

afterEach(() => {
  vi.restoreAllMocks();
});

describe("heic.fyi samples", () => {
  it.each(CASES)("%s matches its README row", (name) => {
    const data = load(name);
    expect(data.length).toBe(rows.get(name)?.bytes);
    expect(sha256(data)).toBe(rows.get(name)?.sha);
  });

  it.each(CASES)("%s passes the dropzone without a MIME type", (name) => {
    // Windows Chromium gives .hif and .heics no type; the content check must still see them.
    expect(matchesAccept({ name, type: "" }, ACCEPT)).toBe(true);
  });

  it.each(CASES)("%s is refused as %s by scan and clean", (name, code) => {
    const data = load(name);
    expect(isHeic(data)).toBe(code === "heic");
    expect(scanBytes(data)).toMatchObject({ ok: false, code });
    expect(cleanBytes(data)).toMatchObject({ ok: false, code });
  });

  it.each(CASES)("%s is refused from its first bytes, never read whole", async (name, code) => {
    const { file, full } = headOnlyFile(load(name), name);
    expect(await readInput(file)).toMatchObject({ ok: false, code });
    expect(full()).toBe(0);
  });

  it("refuses a damaged ftyp and a truncated HEIC without crashing", async () => {
    // As broken-ftyp.heic and broken-truncated.heic: zero brands; a HEIC cut after its meta box.
    const meta = concat([0, 0, 0, 16], ascii("meta"), new Uint8Array(8));
    const zeroBrands = concat([0, 0, 0, 28], ascii("ftyp"), new Uint8Array(20), meta);
    const truncated = concat(
      [0, 0, 0, 28],
      ascii("ftypheic"),
      [0, 0, 0, 0],
      ascii("mif1heicmiaf"),
      meta,
    );
    for (const [data, code] of [
      [zeroBrands, "unsupported-format"],
      [truncated, "heic"],
    ] as const) {
      expect(scanBytes(data)).toMatchObject({ ok: false, code });
      expect(await readInput(new File([data], "broken.heic"))).toMatchObject({ ok: false, code });
    }
  });

  it("cleans a JPEG named .heic by content and keeps its name", async () => {
    const jpeg = new Uint8Array(readFileSync("tests/fixtures/images/synthetic/jpeg-c2pa.jpg"));
    const name = "jpeg-with-heic-extension.heic";
    expect(matchesAccept({ name, type: "image/heic" }, ACCEPT)).toBe(true);
    const input = await readInput(new File([jpeg], name));
    if (!input.ok) throw new Error(`read failed: ${input.code}`);
    const result = cleanBytes(input.value);
    expect(result).toMatchObject({ ok: true, value: { type: "image/jpeg" } });
    expect(outputNames([name])).toEqual([name]);
  });

  const LARGE = "large-48mp-grid.heic";
  it.skipIf(!existsSync(path(LARGE)))(`${LARGE} (local only) is refused from 4 KB`, async () => {
    const data = load(LARGE);
    // The pack's published SHA-256 (heic-fyi/README.md, local-only table).
    expect(sha256(data)).toBe("bf62ab0056e848f7a9fbec4254299d6be1da92a95569a781d3fa0e9e1875ab30");
    const { file, full } = headOnlyFile(data, LARGE);
    const slice = vi.spyOn(file, "slice");
    expect(await readInput(file)).toMatchObject({ ok: false, code: "heic" });
    expect(slice).toHaveBeenCalledExactlyOnceWith(0, HEAD_BYTES);
    expect(full()).toBe(0);
  });
});
