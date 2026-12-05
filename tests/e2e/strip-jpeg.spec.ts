/// <reference types="node" />
import type { Page } from "@playwright/test";
import { stripJpeg } from "../../src/lib/image/metadata/strip-jpeg";
import {
  ascii,
  betweenScans,
  buildTiff,
  concat,
  exifSegment,
  JFIF,
  JPEG_BODY_MARKER,
  JPEG_BODY_PROGRESSIVE,
  jpeg,
  LONG,
  orientationTiff,
  photoshopSegment,
  segment,
  xmpPacket,
  xmpSegment,
} from "../../src/lib/image/metadata/test-builders";
import { expect, test } from "./fixtures";

// Stripped JPEGs display upright. The test image is 24×16, black with a white
// 8×8 block at the stored top left, so each Orientation gives a distinct displayed size and
// corner. Decoding runs on about:blank (no site page or CSP involved), through <img> (what the
// page displays) and createImageBitmap (what the tools' workers use).

interface View {
  readonly width: number;
  readonly height: number;
  /** Red channel, row by row. */
  readonly pixels: readonly number[];
}

type Mode = "img" | "bitmap";

async function render(page: Page, bytes: Uint8Array, mode: Mode): Promise<View> {
  const base64 = Buffer.from(bytes).toString("base64");
  return page.evaluate(
    async ({ base64, mode }) => {
      const data = Uint8Array.from(atob(base64), (char) => char.charCodeAt(0));
      const blob = new Blob([data], { type: "image/jpeg" });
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
      const pixels: number[] = [];
      for (let i = 0; i < rgba.length; i += 4) pixels.push(rgba[i] ?? 0);
      return { width, height, pixels };
    },
    { base64, mode },
  );
}

/** "W" or "." per 8×8 block, rows joined with "/". */
function blocks(view: View): string {
  const rows: string[] = [];
  for (let y = 4; y < view.height; y += 8) {
    let row = "";
    for (let x = 4; x < view.width; x += 8) {
      row += (view.pixels[y * view.width + x] ?? 0) > 128 ? "W" : ".";
    }
    rows.push(row);
  }
  return rows.join("/");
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

const describeView = (view: View) => `${view.width}x${view.height} ${blocks(view)}`;

function stripped(input: Uint8Array): Uint8Array {
  const result = stripJpeg(input);
  if (!result.ok) throw new Error(`refused: ${result.code}: ${result.detail}`);
  return result.bytes;
}

/** Output displays exactly like the input (same size, same pixels) in this engine. */
async function expectSameDisplay(page: Page, input: Uint8Array, display: string): Promise<void> {
  const output = stripped(input);
  for (const mode of ["img", "bitmap"] as const) {
    const before = await render(page, input, mode);
    const after = await render(page, output, mode);
    expect(describeView(after), mode).toBe(display);
    expect(describeView(before), mode).toBe(display);
    expect(after.pixels, mode).toEqual(before.pixels);
  }
}

test.describe("stripJpeg output decodes upright", () => {
  for (const byteOrder of ["II", "MM"] as const) {
    test(`Orientation 1–8 (${byteOrder})`, async ({ page }) => {
      for (let n = 1; n <= 8; n++) {
        const metadata = [
          JFIF,
          exifSegment(orientationTiff(n, byteOrder)),
          xmpSegment(xmpPacket("")),
          photoshopSegment("x"),
          segment(0xfe, ascii("comment")),
        ];
        await expectSameDisplay(
          page,
          jpeg(metadata, undefined, JPEG_BODY_MARKER),
          UPRIGHT[n] ?? "",
        );
      }
    });
  }

  test("progressive, with APP segments between scans", async ({ page }) => {
    const body = betweenScans(JPEG_BODY_PROGRESSIVE, [photoshopSegment("x"), segment(0xfe, [1])]);
    const input = jpeg([JFIF, exifSegment(orientationTiff(6, "MM"))], undefined, body);
    await expectSameDisplay(page, input, UPRIGHT[6] ?? "");
  });

  test("no APP0: the APP1 follows SOI", async ({ page }) => {
    const input = jpeg([exifSegment(orientationTiff(7, "II"))], undefined, JPEG_BODY_MARKER);
    await expectSameDisplay(page, input, UPRIGHT[7] ?? "");
  });

  test("EXIF after the first SOS is ignored by the browser and by stripJpeg", async ({ page }) => {
    const body = betweenScans(JPEG_BODY_PROGRESSIVE, [exifSegment(orientationTiff(6, "MM"))]);
    await expectSameDisplay(page, jpeg([JFIF], undefined, body), UPRIGHT[1] ?? "");
  });

  test("Orientation that is not one SHORT is ignored by the browser and by stripJpeg", async ({
    page,
  }) => {
    const long = buildTiff({ byteOrder: "MM", ifd0: [{ tag: 0x0112, type: LONG, value: [6] }] });
    await expectSameDisplay(
      page,
      jpeg([JFIF, exifSegment(long)], undefined, JPEG_BODY_MARKER),
      UPRIGHT[1] ?? "",
    );
  });

  test("a single EXIF block with an unreadable IFD0 is treated as no Orientation", async ({
    page,
  }) => {
    const unreadable = [
      exifSegment(concat(ascii("MM"), [0, 42, 0, 0, 0x27, 0x0f], new Uint8Array(16))), // IFD0 at 9999
      exifSegment(concat(ascii("MM"), [0, 43, 0, 0, 0, 8], new Uint8Array(18))), // magic 43
      segment(0xe1, ascii("Exif\0\0")), // no TIFF header
    ];
    for (const block of unreadable) {
      await expectSameDisplay(
        page,
        jpeg([JFIF, block], undefined, JPEG_BODY_MARKER),
        UPRIGHT[1] ?? "",
      );
    }
  });

  test("two EXIF blocks with values: the first wins", async ({ page }) => {
    const input = jpeg(
      [JFIF, exifSegment(orientationTiff(3, "MM")), exifSegment(orientationTiff(6, "MM"))],
      undefined,
      JPEG_BODY_MARKER,
    );
    await expectSameDisplay(page, input, UPRIGHT[3] ?? "");
  });

  test("an unreadable first EXIF block before a later Orientation is refused", async ({
    page,
    browserName,
  }) => {
    // Why stripJpeg refuses: WebKit applies the later block, Chromium and Firefox do not, so no
    // output could display like the input in every engine.
    const input = jpeg(
      [
        JFIF,
        exifSegment(concat(ascii("MM"), [0, 43, 0, 0, 0, 8], new Uint8Array(18))),
        exifSegment(orientationTiff(6, "MM")),
      ],
      undefined,
      JPEG_BODY_MARKER,
    );
    expect(stripJpeg(input)).toMatchObject({ ok: false, code: "orientation-conflict" });
    const shown = describeView(await render(page, input, "img"));
    expect(shown).toBe(browserName === "webkit" ? UPRIGHT[6] : UPRIGHT[1]);
  });

  test("where Firefox ignores the input's EXIF, the output is upright in Firefox too", async ({
    page,
    browserName,
  }) => {
    // Firefox reads only the first APP1 and needs Exif\0\0; Chromium and WebKit find the EXIF.
    const inputs = [
      jpeg(
        [JFIF, xmpSegment(xmpPacket("")), exifSegment(orientationTiff(6, "MM"))],
        undefined,
        JPEG_BODY_MARKER,
      ),
      jpeg(
        [JFIF, segment(0xe1, concat(ascii("Exif\0\xff"), orientationTiff(6, "MM")))],
        undefined,
        JPEG_BODY_MARKER,
      ),
    ];
    for (const input of inputs) {
      const before = describeView(await render(page, input, "img"));
      expect(before).toBe(browserName === "firefox" ? UPRIGHT[1] : UPRIGHT[6]);
      expect(describeView(await render(page, stripped(input), "img"))).toBe(UPRIGHT[6]);
    }
  });
});
