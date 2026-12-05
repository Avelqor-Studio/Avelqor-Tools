// Module and finder styles and the compressed PNG. Every style the island offers is
// downloaded as a PNG at 128 to 2048 px and read back by jsQR; the SVG of each is decoded in a real
// browser by tests/e2e/qr-styles.spec.ts. Logos are in logo.test.ts.
import { inflateSync } from "node:zlib";
import { describe, expect, it } from "vitest";
import { deflateRaw, zlib } from "./deflate";
import { buildMatrix, type QrMatrix } from "./matrix";
import { layout, pngBytes, rgbaPng } from "./png";
import { decode, decodePng, noiseLogo, pixelAt } from "./qr-test-helpers";
import { type RenderOptions, renderSvg, svgLayers } from "./render-svg";
import {
  allowedStyle,
  FINDER_STYLES,
  finderPairAllowed,
  inFinder,
  inPattern,
  MODULE_STYLES,
  type QrStyle,
  SQUARE_STYLE,
  styledModules,
} from "./styles";

const BASE = { foreground: "#000000", background: "#ffffff", quietZone: 4 } as const;

/** Every style the island offers: 3 module styles × 3 corner styles (ring and center alike). */
const OFFERED: QrStyle[] = MODULE_STYLES.flatMap((module) =>
  FINDER_STYLES.map((corner) => ({ module, finderOuter: corner, finderInner: corner })),
);
/** Every pair styles.ts can draw, offered or not. */
const ALL: QrStyle[] = MODULE_STYLES.flatMap((module) =>
  FINDER_STYLES.flatMap((finderOuter) =>
    FINDER_STYLES.map((finderInner) => ({ module, finderOuter, finderInner })),
  ),
);
const name = (style: QrStyle) => `${style.module}/${style.finderOuter}/${style.finderInner}`;

function matrix(text: string, ecc: "L" | "M" | "Q" | "H" = "M"): QrMatrix {
  const built = buildMatrix(text, ecc);
  if (!built) throw new Error("matrix");
  return built;
}

const png = (code: QrMatrix, options: RenderOptions, width: number) =>
  decodePng(pngBytes(code, options, width));

describe("module and finder styles", () => {
  const code = matrix("https://example.com/styles");
  const v7 = matrix(`https://example.com/${"alignment/".repeat(8)}`, "Q");

  it.each(OFFERED)("$module, $finderOuter corners: the PNG scans from 128 to 2048 px", (style) => {
    for (const width of [128, 256, 512, 1024, 2048]) {
      const pixels = png(code, { ...BASE, style }, width);
      expect([pixels.width, pixels.height]).toEqual([width, width]);
      expect(decode(pixels), `${name(style)} at ${width}`).toBe("https://example.com/styles");
    }
  });

  it.each(OFFERED)(
    "$module, $finderOuter corners: scans in color, at level H and at version 7",
    (style) => {
      const dense = matrix("https://example.com/a/longer/path?with=query&and=more", "H");
      const colors = { foreground: "#0b3d5c", background: "#fff8e1", quietZone: 4, style };
      expect(decode(png(dense, colors, 512))).toBe(
        "https://example.com/a/longer/path?with=query&and=more",
      );
      expect(v7.version).toBeGreaterThanOrEqual(7);
      for (const width of [512, 1024])
        expect(decode(png(v7, { ...BASE, style }, width))).toBe(
          `https://example.com/${"alignment/".repeat(8)}`,
        );
    },
  );

  it("offers a ring and center of one shape; a mixed pair from a link becomes the ring's shape", () => {
    expect(ALL.filter((style) => finderPairAllowed(style.finderOuter, style.finderInner))).toEqual(
      OFFERED,
    );
    expect(allowedStyle({ module: "dots", finderOuter: "square", finderInner: "circle" })).toEqual({
      module: "dots",
      finderOuter: "square",
      finderInner: "square",
    });
    expect(allowedStyle(OFFERED[4] ?? SQUARE_STYLE)).toBe(OFFERED[4]);
  });

  it("draws every pair styles.ts knows; the offered ones scan", () => {
    for (const style of ALL) {
      const pixels = png(code, { ...BASE, style }, 256);
      if (finderPairAllowed(style.finderOuter, style.finderInner))
        expect(decode(pixels), name(style)).toBe("https://example.com/styles");
    }
  });

  it("draws the finder and alignment patterns only with the corner style", () => {
    for (const module of MODULE_STYLES) {
      const drawn = styledModules(v7, module);
      expect(drawn.some(({ x, y }) => inFinder(v7.size, x, y))).toBe(false);
      expect(drawn.some(({ x, y }) => inPattern(v7, x, y))).toBe(false);
    }
    // The outer corner of a finder is dark when square and background when round.
    const corner = (finderOuter: QrStyle["finderOuter"]) => {
      const style = { module: "dots", finderOuter, finderInner: finderOuter } as const;
      const pixels = png(code, { ...BASE, style }, 1024);
      const { scale, offset } = layout(code, 4, 1024);
      const at = offset + 4 * scale + 1;
      return pixelAt(pixels, at, at);
    };
    expect(corner("square")).toEqual([0, 0, 0]);
    expect(corner("rounded")).toEqual([255, 255, 255]);
    expect(corner("circle")).toEqual([255, 255, 255]);
  });

  it.each(OFFERED)("SVG snapshot: $module, $finderOuter corners", async (style) => {
    const svg = renderSvg(matrix("https://example.com/v2"), { ...BASE, style });
    expect(svg).not.toMatch(/href|<image|<script|<style|url\(/);
    await expect(svg).toMatchFileSnapshot(
      `./__snapshots__/style-${style.module}-${style.finderOuter}.svg`,
    );
  });

  it("keeps the plain style as before: one path of square runs, crisp edges, a 1-bit PNG", () => {
    expect(renderSvg(code, BASE)).toContain('shape-rendering="crispEdges"');
    expect(svgLayers(code, { ...BASE, style: SQUARE_STYLE }).path).toMatch(/^M4 4h7v1h-7z/);
    expect(renderSvg(code, { ...BASE, style: { ...SQUARE_STYLE, module: "dots" } })).not.toContain(
      "crispEdges",
    );
    expect(png(code, BASE, 512).bitDepth).toBe(1);
    expect(png(code, { ...BASE, style: OFFERED[4] ?? SQUARE_STYLE }, 512).bitDepth).toBe(4);
  });
});

describe("compressed PNG", () => {
  it("deflate round-trips through zlib's inflate", () => {
    let seed = 7;
    const random = () => {
      seed = (seed * 1103515245 + 12345) & 0x7fffffff;
      return seed & 0xff;
    };
    const inputs = [
      new Uint8Array(0),
      new Uint8Array([1, 2, 3]),
      new Uint8Array(100_000).fill(0),
      Uint8Array.from({ length: 70_000 }, random),
      Uint8Array.from({ length: 200_000 }, (_, i) =>
        i % 513 < 40 ? random() : (i >> 7) & 1 ? 255 : 0,
      ),
    ];
    for (const input of inputs) {
      expect(Buffer.compare(inflateSync(zlib(input)), Buffer.from(input))).toBe(0);
      expect(deflateRaw(input).length).toBeGreaterThan(0);
    }
  });

  it("the 1024 px example PNG is under 20 KB (it was about 130 KB stored)", () => {
    const code = matrix("https://example.com/menu");
    const bytes = pngBytes(code, BASE, 1024);
    expect(bytes.length).toBeLessThan(20 * 1024);
    expect(decode(decodePng(bytes))).toBe("https://example.com/menu");
    for (const style of OFFERED)
      expect(pngBytes(code, { ...BASE, style }, 1024).length, name(style)).toBeLessThan(40 * 1024);
  });

  it("re-encodes a logo as RGBA with nothing but its pixels", () => {
    const logo = noiseLogo(5, 3);
    const pixels = decodePng(rgbaPng(logo.rgba, 5, 3));
    expect([pixels.width, pixels.height, pixels.colorType]).toEqual([5, 3, 6]);
    expect(Array.from(pixels.data)).toEqual(Array.from(logo.rgba));
  });
});
