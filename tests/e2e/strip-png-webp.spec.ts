/// <reference types="node" />
import { readFileSync } from "node:fs";
import type { Page } from "@playwright/test";
import { stripPng } from "../../src/lib/image/metadata/strip-png";
import { stripWebp } from "../../src/lib/image/metadata/strip-webp";
import {
  ALPH_ORIENT,
  ANIM_ORIENT,
  ANMF_ORIENT,
  ascii,
  buildTiff,
  colourPng,
  concat,
  iccpChunk,
  LONG,
  orientApng,
  orientationTiff,
  orientPng,
  pngChunk,
  rgbProfile,
  riffChunk,
  SHORT,
  VP8_ORIENT,
  VP8L_ORIENT,
  VP8L_RED,
  vp8xCanvas,
  webp,
} from "../../src/lib/image/metadata/test-builders";
import { expect, test } from "./fixtures";

// Stripped PNG and WebP files display exactly like the input, and
// the per-engine behaviour behind each rule of the PNG and WebP strippers stays as measured. Images are 24×16
// (black, white 8×8 block at the stored top left, as in strip-jpeg.spec.ts) or the colour test
// image (left (200, 40, 40), right grey 128). Decoding runs on about:blank through <img> and
// createImageBitmap. Playwright's Firefox runs without colour management, so colour rules were
// measured there with gfx.color_management.mode 2; here they are asserted for
// Chromium and WebKit only.

interface View {
  readonly width: number;
  readonly height: number;
  /** Red channel at the centre of each 8×8 block, row by row. */
  readonly samples: readonly number[];
  /** RGB of the top-left pixel. */
  readonly first: readonly number[];
  /** All RGBA bytes, base64 (one string compares much faster than a large array). */
  readonly pixels: string;
}

type Mode = "img" | "bitmap";
const MODES = ["img", "bitmap"] as const;

async function render(page: Page, bytes: Uint8Array, type: string, mode: Mode): Promise<View> {
  const base64 = Buffer.from(bytes).toString("base64");
  return page.evaluate(
    async ({ base64, type, mode }) => {
      const data = Uint8Array.from(atob(base64), (char) => char.charCodeAt(0));
      const blob = new Blob([data], { type });
      let source: CanvasImageSource;
      let width: number;
      let height: number;
      if (mode === "img") {
        const img = new Image();
        img.src = URL.createObjectURL(blob);
        await img.decode();
        source = img;
        width = img.naturalWidth;
        height = img.naturalHeight;
      } else {
        const bitmap = await createImageBitmap(blob);
        source = bitmap;
        width = bitmap.width;
        height = bitmap.height;
      }
      const canvas = document.createElement("canvas");
      canvas.width = width;
      canvas.height = height;
      const context = canvas.getContext("2d");
      if (!context) throw new Error("no 2d context");
      context.drawImage(source, 0, 0);
      const rgba = context.getImageData(0, 0, width, height).data;
      const samples: number[] = [];
      for (let y = 4; y < height; y += 8) {
        for (let x = 4; x < width; x += 8) samples.push(rgba[(y * width + x) * 4] ?? 0);
      }
      let binary = "";
      for (let i = 0; i < rgba.length; i += 0x8000) {
        binary += String.fromCharCode(...rgba.subarray(i, i + 0x8000));
      }
      const first = Array.from(rgba.subarray(0, 3));
      return { width, height, samples, first, pixels: btoa(binary) };
    },
    { base64, type, mode },
  );
}

/** Size and "W" or "." per 8×8 block (red channel), rows joined with "/". */
function describeView(view: View): string {
  const columns = Math.floor((view.width - 4 + 7) / 8);
  const rows: string[] = [];
  for (let i = 0; i < view.samples.length; i += columns) {
    rows.push(
      view.samples
        .slice(i, i + columns)
        .map((red) => (red > 128 ? "W" : "."))
        .join(""),
    );
  }
  return `${view.width}x${view.height} ${rows.join("/")}`;
}

/** How Orientation `n` displays the stored image (EXIF 3.0, Orientation tag). */
const UPRIGHT: Readonly<Record<number, string>> = {
  1: "24x16 W../...",
  2: "24x16 ..W/...",
  3: "24x16 .../..W",
  4: "24x16 .../W..",
  5: "16x24 W./../..",
  6: "16x24 .W/../..",
  7: "16x24 ../../.W",
  8: "16x24 ../../W.",
};

const PNG = "image/png";
const WEBP = "image/webp";

function strip(input: Uint8Array, type: string): Uint8Array {
  const result = type === PNG ? stripPng(input) : stripWebp(input);
  if (!result.ok) throw new Error(`refused: ${result.code}: ${result.detail}`);
  return result.bytes;
}

/** Output displays exactly like the input (same size, same RGBA) in this engine. */
async function expectSameDisplay(
  page: Page,
  input: Uint8Array,
  type: string,
  display?: string,
): Promise<void> {
  const output = strip(input, type);
  for (const mode of MODES) {
    const before = await render(page, input, type, mode);
    const after = await render(page, output, type, mode);
    if (display !== undefined) {
      expect(describeView(before), mode).toBe(display);
      expect(describeView(after), mode).toBe(display);
    }
    expect([after.width, after.height], mode).toEqual([before.width, before.height]);
    expect(after.pixels === before.pixels, `${mode}: same pixels`).toBe(true);
  }
}

const exif = (tiff: Uint8Array) => pngChunk("eXIf", tiff);
const unreadableTiff = concat(ascii("MM"), [0, 43, 0, 0, 0, 8], new Uint8Array(18));
const repeatedTiff = buildTiff({
  byteOrder: "MM",
  ifd0: [
    { tag: 0x0112, type: SHORT, value: [6] },
    { tag: 0x0112, type: SHORT, value: [3] },
  ],
});
const badCrc = (chunk: Uint8Array) => {
  const copy = chunk.slice();
  copy[copy.length - 1] = (copy[copy.length - 1] ?? 0) ^ 0xff;
  return copy;
};
const u32 = (n: number) => [n >>> 24, (n >>> 16) & 0xff, (n >>> 8) & 0xff, n & 0xff];
const LOSSLESS = riffChunk("VP8L", VP8L_ORIENT);
const extended = (flags: number, ...chunks: Uint8Array[]) =>
  webp([vp8xCanvas(flags, 24, 16), ...chunks]);

test.describe("stripPng output displays like the input", () => {
  for (const byteOrder of ["II", "MM"] as const) {
    test(`eXIf Orientation 1–8 (${byteOrder}): applied by Chromium and Firefox, not WebKit`, async ({
      page,
      browserName,
    }) => {
      for (let n = 1; n <= 8; n++) {
        const input = orientPng([exif(orientationTiff(n, byteOrder))]);
        const shown = browserName === "webkit" ? UPRIGHT[1] : UPRIGHT[n];
        await expectSameDisplay(page, input, PNG, shown);
      }
    });
  }

  test("eXIf forms no engine applies: after IDAT, Exif\\0\\0 prefix, LONG", async ({ page }) => {
    const long = buildTiff({ byteOrder: "MM", ifd0: [{ tag: 0x0112, type: LONG, value: [6] }] });
    const prefixed = concat(ascii("Exif\0\0"), orientationTiff(6, "MM"));
    for (const input of [
      orientPng([], [exif(orientationTiff(6, "MM"))]),
      orientPng([exif(prefixed)]),
      orientPng([exif(long)]),
    ]) {
      await expectSameDisplay(page, input, PNG, UPRIGHT[1]);
    }
  });

  test("two eXIf chunks: the first value wins where eXIf is applied", async ({
    page,
    browserName,
  }) => {
    const input = orientPng([exif(orientationTiff(6, "MM")), exif(orientationTiff(3, "MM"))]);
    await expectSameDisplay(page, input, PNG, browserName === "webkit" ? UPRIGHT[1] : UPRIGHT[6]);
  });

  test("refused Orientation inputs display differently per engine", async ({
    page,
    browserName,
  }) => {
    const cases: [Uint8Array, string, Record<string, string | undefined>][] = [
      [
        orientPng([exif(unreadableTiff), exif(orientationTiff(6, "MM"))]),
        "orientation-conflict",
        { chromium: UPRIGHT[1], firefox: UPRIGHT[6], webkit: UPRIGHT[1] },
      ],
      [
        orientPng([exif(repeatedTiff)]),
        "orientation-conflict",
        { chromium: UPRIGHT[6], firefox: UPRIGHT[3], webkit: UPRIGHT[1] },
      ],
      [
        orientPng([badCrc(exif(orientationTiff(6, "MM"))), exif(orientationTiff(3, "MM"))]),
        "crc-mismatch",
        { chromium: UPRIGHT[3], firefox: UPRIGHT[3], webkit: UPRIGHT[1] },
      ],
    ];
    for (const [input, code, shown] of cases) {
      expect(stripPng(input)).toMatchObject({ ok: false, code });
      expect(describeView(await render(page, input, PNG, "img"))).toBe(shown[browserName]);
    }
  });

  test("colour chunks after IDAT are ignored, so dropping them changes nothing", async ({
    page,
  }) => {
    const chrmSwap = pngChunk(
      "cHRM",
      [31270, 32900, 15000, 6000, 30000, 60000, 64000, 33000].flatMap(u32),
    );
    const after = [
      pngChunk("gAMA", u32(100000)),
      iccpChunk(rgbProfile(true)),
      pngChunk("cICP", [1, 8, 0, 1]),
      pngChunk("pHYs", [...u32(5669), ...u32(5669), 1]),
    ];
    for (const chunk of after) await expectSameDisplay(page, colourPng([], [chunk]), PNG);
    await expectSameDisplay(
      page,
      colourPng([pngChunk("gAMA", u32(100000))], [pngChunk("sRGB", [0])]),
      PNG,
    );
    await expectSameDisplay(page, colourPng([pngChunk("gAMA", u32(45455))], [chrmSwap]), PNG);
  });

  test("kept colour chunks still apply; a renamed iCCP renders the same", async ({
    page,
    browserName,
  }) => {
    const input = colourPng([iccpChunk(rgbProfile(true), "Jane's monitor")]);
    await expectSameDisplay(page, input, PNG);
    if (browserName !== "firefox") {
      // The swapped profile shows the red half as blue: proof the profile is applied.
      const view = await render(page, strip(input, PNG), PNG, "img");
      expect(view.first).toEqual([35, 35, 201]);
    }
    await expectSameDisplay(page, colourPng([pngChunk("gAMA", u32(100000))]), PNG);
  });

  test("dropped chunks that do not change pixels: sBIT, PLTE, sPLT, bKGD, unknown", async ({
    page,
  }) => {
    const trns = pngChunk("tRNS", [0, 0]);
    const inputs = [
      colourPng([pngChunk("sBIT", [4, 4, 4])]),
      colourPng([pngChunk("PLTE", [0, 0, 255, 0, 255, 0])]),
      colourPng([pngChunk("sPLT", concat(ascii("x\0"), [8, 0, 0, 255, 255, 0, 1]))]),
      orientPng([trns, pngChunk("bKGD", [0, 128])]),
      orientPng([pngChunk("iDOT", new Uint8Array(28)), pngChunk("vpAg", new Uint8Array(9))]),
    ];
    for (const input of inputs) await expectSameDisplay(page, input, PNG);
  });

  test("APNG first frame", async ({ page }) => {
    await expectSameDisplay(page, orientApng([pngChunk("tEXt", ascii("Comment\0x"))]), PNG);
  });

  test("fixtures png-exif-xmp-icc.png and png-c2pa.png", async ({ page }) => {
    for (const name of ["png-exif-xmp-icc.png", "png-c2pa.png"]) {
      const input = new Uint8Array(readFileSync(`tests/fixtures/images/synthetic/${name}`));
      await expectSameDisplay(page, input, PNG);
    }
  });
});

test.describe("stripWebp output displays like the input", () => {
  test("no engine applies WebP EXIF Orientation, in any form", async ({ page }) => {
    for (let n = 1; n <= 8; n++) {
      const tiff = orientationTiff(n, n % 2 ? "II" : "MM");
      const inputs = [
        extended(0x08, LOSSLESS, riffChunk("EXIF", tiff)),
        extended(0x00, LOSSLESS, riffChunk("EXIF", tiff)),
        extended(0x08, riffChunk("EXIF", tiff), LOSSLESS),
        webp([LOSSLESS, riffChunk("EXIF", tiff)]),
      ];
      for (const input of inputs) await expectSameDisplay(page, input, WEBP, UPRIGHT[1]);
    }
  });

  test("an ICCP while the ICC flag is clear is ignored, so dropping it changes nothing", async ({
    page,
  }) => {
    const red = riffChunk("VP8L", VP8L_RED);
    await expectSameDisplay(page, extended(0, riffChunk("ICCP", rgbProfile(true)), red), WEBP);
    await expectSameDisplay(page, extended(0x20, red), WEBP);
  });

  test("an ICCP after the image data is refused: Chromium applies it", async ({
    page,
    browserName,
  }) => {
    const input = extended(0x20, riffChunk("VP8L", VP8L_RED), riffChunk("ICCP", rgbProfile(true)));
    expect(stripWebp(input)).toMatchObject({ ok: false, code: "unreadable" });
    const shown = (await render(page, input, WEBP, "img")).first;
    if (browserName === "chromium") expect(shown).toEqual([35, 35, 201]);
    if (browserName === "webkit") expect(shown).toEqual([200, 40, 40]);
  });

  test("lossy, lossy with alpha and an animation with unknown frame chunks", async ({ page }) => {
    const inputs = [
      webp([riffChunk("VP8 ", VP8_ORIENT), riffChunk("XMP ", ascii("<x/>"))]),
      extended(
        0x10 | 0x04,
        riffChunk("ALPH", ALPH_ORIENT),
        riffChunk("VP8 ", VP8_ORIENT),
        riffChunk("XMP ", ascii("<x/>")),
      ),
      extended(
        0x02,
        riffChunk("ANIM", ANIM_ORIENT),
        riffChunk("ANMF", concat(ANMF_ORIENT[0], riffChunk("ABCD", [1, 2, 3]))),
        riffChunk("ANMF", ANMF_ORIENT[1]),
      ),
    ];
    for (const input of inputs) await expectSameDisplay(page, input, WEBP);
  });

  test("fixture webp-exif-xmp-icc.webp", async ({ page }) => {
    const input = new Uint8Array(
      readFileSync("tests/fixtures/images/synthetic/webp-exif-xmp-icc.webp"),
    );
    await expectSameDisplay(page, input, WEBP);
  });
});
