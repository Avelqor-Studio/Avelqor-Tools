/// <reference types="node" />
import { describe, expect, it, vi } from "vitest";
import { colourOf, p3ToSrgb } from "./colour";
import { openPrimary } from "./decode";
import { readInput } from "./logic";
import { notesFor, type Pixels, toPixels } from "./pipeline";
import { fixture, grid, gridDiff, hasFixture, loadLibheif } from "./test-libheif";

// The real libheif-js WASM on the heic.fyi pack (CC0, tests/fixtures/images/heic-fyi/README.md).
// Expected sizes and cases are the pack's own (its README.txt and the cases page);
// "upright" means equal to orientation-1.heic, which has no transform.
const lib = loadLibheif();

/** Byte equality without a deep diff: `toEqual` on megapixel arrays takes seconds. */
const same = (a: Uint8ClampedArray, b: Uint8ClampedArray): boolean =>
  Buffer.from(a.buffer, a.byteOffset, a.byteLength).equals(
    Buffer.from(b.buffer, b.byteOffset, b.byteLength),
  );

function pixels(name: string, format: "jpeg" | "png" = "jpeg"): Pixels {
  const result = toPixels(lib, fixture(name), { format });
  if (!result.ok) throw new Error(`${name}: ${result.code} ${result.detail}`);
  return result.value;
}

/** The primary image as libheif decodes it, before our alpha and colour steps. */
function raw(name: string): Uint8ClampedArray {
  const opened = openPrimary(lib, fixture(name));
  if (!opened.ok) throw new Error(`${name}: ${opened.code}`);
  try {
    const decoded = opened.value.decode();
    if (!decoded.ok) throw new Error(`${name}: ${decoded.code}`);
    return decoded.value;
  } finally {
    opened.value.close();
  }
}

describe("HEIC decode pipeline on the heic.fyi pack", () => {
  const upright = pixels("orientation-1.heic");

  it.each([1, 2, 3, 4, 5, 6, 7, 8])("orientation-%i decodes upright (irot/imir applied)", (n) => {
    const out = pixels(`orientation-${n}.heic`);
    expect([out.width, out.height]).toEqual([1200, 800]);
    expect(gridDiff(grid(out.rgba, 1200, 800), grid(upright.rgba, 1200, 800))).toBeLessThan(1);
    expect(out.notes).toEqual([]);
  });

  it("would notice a mirrored image (the grid comparison is not trivially true)", () => {
    // A left-right mirror of the upright chart, as orientation-2 would decode without imir.
    const base = grid(upright.rgba, 1200, 800);
    const mirrored = [...upright.rgba];
    const flipped = new Uint8ClampedArray(upright.rgba.length);
    for (let y = 0; y < 800; y++)
      for (let x = 0; x < 1200; x++)
        for (let c = 0; c < 4; c++)
          flipped[(y * 1200 + x) * 4 + c] = mirrored[(y * 1200 + (1199 - x)) * 4 + c] ?? 0;
    expect(gridDiff(grid(flipped, 1200, 800), base)).toBeGreaterThan(5);
  });

  it("converts the primary image of a burst, not the first, with the multi-image note", () => {
    const out = pixels("multi-image-burst.heic");
    expect([out.width, out.height]).toEqual([1280, 960]);
    expect(out.notes).toEqual([{ kind: "multi-image", images: 4 }]);
    // libheif's own list: the primary is the third of four top-level images (pack README).
    const list = lib as unknown as {
      heif_context_alloc(): object;
      heif_context_read_from_memory(c: object, b: Uint8Array): unknown;
      heif_js_context_get_list_of_top_level_image_IDs(c: object): number[];
      heif_js_context_get_image_handle(c: object, id: number): object;
      heif_image_handle_is_primary_image(h: object): number;
      heif_image_handle_release(h: object): void;
      heif_context_free(c: object): void;
    };
    const context = list.heif_context_alloc();
    list.heif_context_read_from_memory(context, fixture("multi-image-burst.heic"));
    const primary = list.heif_js_context_get_list_of_top_level_image_IDs(context).map((id) => {
      const handle = list.heif_js_context_get_image_handle(context, id);
      const isPrimary = list.heif_image_handle_is_primary_image(handle) !== 0;
      list.heif_image_handle_release(handle);
      return isPrimary;
    });
    list.heif_context_free(context);
    expect(primary).toEqual([false, false, true, false]);
  });

  it("fills transparency white for JPG and keeps it for PNG", () => {
    const jpg = pixels("alpha-transparency.heic", "jpeg");
    const png = pixels("alpha-transparency.heic", "png");
    expect([jpg.width, jpg.height]).toEqual([1200, 1200]);
    let transparent = 0;
    let opaque = 0;
    const wrong: number[] = [];
    for (let i = 0; i < png.rgba.length; i += 4) {
      const alpha = png.rgba[i + 3] ?? 0;
      const white = jpg.rgba[i] === 255 && jpg.rgba[i + 1] === 255 && jpg.rgba[i + 2] === 255;
      if (alpha === 0) transparent++;
      if (alpha === 255) opaque++;
      const bad =
        jpg.rgba[i + 3] !== 255 ||
        (alpha === 0 && !white) ||
        (alpha === 255 && jpg.rgba[i] !== png.rgba[i]);
      if (bad) wrong.push(i);
    }
    expect(wrong.slice(0, 5)).toEqual([]);
    expect(transparent).toBeGreaterThan(10_000);
    expect(opaque).toBeGreaterThan(10_000);
  });

  it("converts the Display P3 ICC image to sRGB (10-bit source)", () => {
    const opened = openPrimary(lib, fixture("display-p3-10bit.heic"));
    if (!opened.ok) throw new Error(opened.code);
    expect(opened.value.colour.icc?.byteLength).toBe(600);
    expect(colourOf(opened.value.colour)).toEqual({ space: "display-p3", hdr: false });
    opened.value.close();

    const before = raw("display-p3-10bit.heic");
    const out = pixels("display-p3-10bit.heic");
    expect([out.width, out.height]).toEqual([1600, 1200]);
    expect(out.notes).toEqual([]);
    const expected = new Uint8ClampedArray(before);
    p3ToSrgb(expected);
    expect(same(out.rgba, expected)).toBe(true);
    expect(gridDiff(grid(out.rgba, 1600, 1200), grid(before, 1600, 1200))).toBeGreaterThan(1);
  });

  it("notes the colour space only when it is not converted: never for Display P3", () => {
    const opened = openPrimary(lib, fixture("display-p3-10bit.heic"));
    if (!opened.ok) throw new Error(opened.code);
    const icc = opened.value.colour.icc;
    opened.value.close();
    const nclx = (primaries: number, transfer: number) =>
      notesFor(1, colourOf({ icc: null, nclx: { primaries, transfer } }));
    // Display P3 both ways: the fixture's matching ICC, and nclx primaries 12 (no fixture has it).
    expect(notesFor(1, colourOf({ icc, nclx: null }))).toEqual([]);
    expect(nclx(12, 13)).toEqual([]);
    expect(nclx(12, 1)).toEqual([]);
    // sRGB and the HEIF default (nothing signalled).
    expect(nclx(1, 13)).toEqual([]);
    expect(notesFor(1, colourOf({ icc: null, nclx: null }))).toEqual([]);
    // Not converted: BT.2020 SDR, a linear transfer, an ICC we don't recognise.
    const colourSpace = [{ kind: "may-look-different", reason: "colour-space" }];
    expect(nclx(9, 14)).toEqual(colourSpace);
    expect(nclx(1, 8)).toEqual(colourSpace);
    expect(notesFor(1, colourOf({ icc: new Uint8Array(200), nclx: null }))).toEqual(colourSpace);
    // HDR gets its own note, not both.
    expect(nclx(9, 16)).toEqual([{ kind: "may-look-different", reason: "hdr" }]);
  });

  it("passes sRGB pixels through unchanged", () => {
    const opened = openPrimary(lib, fixture("basic-8bit-srgb.heic"));
    if (!opened.ok) throw new Error(opened.code);
    // nclx BT.709 primaries, sRGB transfer (H.273 code points 1 and 13), no ICC.
    expect(opened.value.colour).toEqual({ icc: null, nclx: { primaries: 1, transfer: 13 } });
    opened.value.close();
    const out = pixels("basic-8bit-srgb.heic");
    expect(same(out.rgba, raw("basic-8bit-srgb.heic"))).toBe(true);
    expect(out.notes).toEqual([]);
  });

  it("decodes 10-bit 4:2:2 (camera-style .hif) to 8-bit", () => {
    const out = pixels("camera-style-10bit-422.hif");
    expect([out.width, out.height]).toEqual([1600, 1200]);
    expect(out.notes).toEqual([]);
  });

  it("converts PQ HDR without tone mapping, with the may-look-different note", () => {
    const opened = openPrimary(lib, fixture("hdr-pq-10bit-bt2020.heic"));
    if (!opened.ok) throw new Error(opened.code);
    // BT.2020 primaries (9), PQ transfer (16).
    expect(opened.value.colour.nclx).toEqual({ primaries: 9, transfer: 16 });
    opened.value.close();
    const out = pixels("hdr-pq-10bit-bt2020.heic");
    expect(out.notes).toEqual([{ kind: "may-look-different", reason: "hdr" }]);
    expect(same(out.rgba, raw("hdr-pq-10bit-bt2020.heic"))).toBe(true);
  });

  it.each([
    ["grid-12mp-512px-tiles.heic", 4032, 3024],
    ["depth-map.heic", 1200, 900],
    ["thumbnail-embedded.heic", 1600, 1200],
    ["generic-mif1-brand.heif", 1600, 1200],
    ["image-sequence.heics", 640, 480],
    ["heic-with-jpg-extension.jpg", 1600, 1200],
  ])("converts %s at %i × %i, primary image only", (name, width, height) => {
    const out = pixels(name);
    expect([out.width, out.height]).toEqual([width, height]);
    expect(out.notes).toEqual([]);
  });

  it("reports a truncated HEIC as damaged instead of crashing", async () => {
    const input = await readInput(new File([fixture("broken-truncated.heic")], "x.heic"));
    if (!input.ok) throw new Error(input.code);
    expect(toPixels(lib, input.value, { format: "jpeg" })).toMatchObject({
      ok: false,
      code: "damaged",
    });
  });

  it.each(["broken-ftyp.heic", "jpeg-with-heic-extension.heic", "av1-image.avif"])(
    "refuses %s as not-heic from its first bytes",
    async (name) => {
      const file = new File([fixture(name)], name);
      const full = vi.spyOn(file, "arrayBuffer");
      expect(await readInput(file)).toMatchObject({ ok: false, code: "not-heic" });
      expect(full).not.toHaveBeenCalled();
    },
  );

  it("refuses an image above the pixel limit before the canvas test or decoding", () => {
    const checkCanvas = vi.fn(() => null);
    const result = toPixels(lib, fixture("basic-8bit-srgb.heic"), {
      format: "jpeg",
      checkCanvas,
      maxPixels: 1600 * 1200 - 1,
    });
    expect(result).toMatchObject({ ok: false, code: "too-many-pixels" });
    expect(checkCanvas).not.toHaveBeenCalled();
  });

  it("stops at the canvas test with its code, given the image size", () => {
    const checkCanvas = vi.fn(() => "too-large-for-browser" as const);
    const result = toPixels(lib, fixture("grid-12mp-512px-tiles.heic"), {
      format: "jpeg",
      checkCanvas,
    });
    expect(result).toMatchObject({ ok: false, code: "too-large-for-browser" });
    expect(checkCanvas).toHaveBeenCalledExactlyOnceWith(4032, 3024);
  });

  const LARGE = "large-48mp-grid.heic";
  // About 2.5 s alone, more while the other test files run in parallel.
  it.skipIf(!hasFixture(LARGE))(
    `${LARGE} (local only) converts at 8064 × 6048`,
    () => {
      const out = pixels(LARGE);
      expect([out.width, out.height]).toEqual([8064, 6048]);
    },
    60_000,
  );
});
