// Logo placement and module clearing and the logo warnings. Every
// level, logo size and offered style that places a logo is downloaded as a PNG with five kinds of
// picture (a transparent one, a flat mark, a gradient, stripes and a photo-like texture) and read
// back by jsQR. Random noise, harder than any real logo, is checked with square corners.
import { describe, expect, it } from "vitest";
import { FN, functionPatterns } from "./function-patterns";
import {
  clearBox,
  coverage,
  LOGO_SIZES,
  type LogoImage,
  MAX_SHARE,
  type PlacedLogo,
  placeLogo,
} from "./logo";
import { buildMatrix, ECC_LEVELS, type EccLevel, type QrMatrix } from "./matrix";
import { pngBytes } from "./png";
import { decode, decodePng, noiseLogo } from "./qr-test-helpers";
import { type RenderOptions, renderSvg } from "./render-svg";
import { FINDER_STYLES, MODULE_STYLES, type QrStyle, SQUARE_STYLE } from "./styles";
import { SAFE_SHARE, warnings } from "./warnings";

const BASE = { foreground: "#000000", background: "#ffffff", quietZone: 4 } as const;
const OFFERED: QrStyle[] = MODULE_STYLES.flatMap((module) =>
  FINDER_STYLES.map((corner) => ({ module, finderOuter: corner, finderInner: corner })),
);

function picture(
  width: number,
  height: number,
  pixel: (x: number, y: number) => number[],
): LogoImage {
  const rgba = new Uint8ClampedArray(width * height * 4);
  for (let y = 0; y < height; y++)
    for (let x = 0; x < width; x++) rgba.set(pixel(x, y), (y * width + x) * 4);
  return { width, height, rgba, dataUri: "data:image/png;base64," };
}

const LOGOS: Record<string, LogoImage> = {
  transparent: picture(16, 16, () => [0, 0, 0, 0]),
  mark: picture(200, 200, (x, y) =>
    Math.hypot(x - 100, y - 100) < 90
      ? Math.abs(x - 100) < 25
        ? [255, 255, 255, 255]
        : [200, 30, 40, 255]
      : [0, 0, 0, 0],
  ),
  gradient: picture(300, 200, (x, y) => [x * 0.8, y, 255 - x * 0.8, 255]),
  stripes: picture(200, 200, (x) => ((x >> 3) & 1 ? [0, 0, 0, 255] : [255, 255, 255, 255])),
  photo: picture(256, 256, (x, y) => [
    128 + 100 * Math.sin(x / 9) * Math.cos(y / 13),
    128 + 90 * Math.sin((x + y) / 17),
    128 + 80 * Math.cos(x / 5 - y / 7),
    255,
  ]),
};

function matrix(text: string, ecc: EccLevel): QrMatrix {
  const built = buildMatrix(text, ecc);
  if (!built) throw new Error("matrix");
  return built;
}

/** A matrix of exactly `version`, from the shortest repeated text that needs it. */
function versionMatrix(version: number, ecc: EccLevel): QrMatrix {
  let low = 1;
  let high = 3000;
  while (low < high) {
    const mid = (low + high) >> 1;
    const built = buildMatrix("a".repeat(mid), ecc);
    if (!built || built.version >= version) high = mid;
    else low = mid + 1;
  }
  const built = buildMatrix("a".repeat(low), ecc);
  if (!built || built.version !== version)
    throw new Error(`no text gives version ${version}${ecc}`);
  return built;
}

const png = (code: QrMatrix, options: RenderOptions, width: number) =>
  decodePng(pngBytes(code, options, width));

/** Codes of versions 2 to 6 at level H, and one of version 14 (no alignment pattern in its middle). */
const TEXTS = [
  "https://ex.co/a",
  "https://example.com/menu",
  "https://example.com/menu/today",
  "https://example.com/menu/today?table=12",
  "https://example.com/menu/today?table=12&lang=en&x",
  `https://example.com/${"long/".repeat(32)}end`,
];

describe("logo placement and clearing", () => {
  it("never clears a function pattern, for any version, level and size", () => {
    for (let version = 1; version <= 40; version++) {
      for (const ecc of ECC_LEVELS) {
        const code = versionMatrix(version, ecc);
        const map = functionPatterns(version);
        for (const size of LOGO_SIZES) {
          const placed = placeLogo(code, size);
          if (!placed.ok) continue;
          // Versions with an odd number of alignment rows have one in the middle: no room there.
          expect(Math.floor(version / 7) % 2, `v${version} has a center pattern`).toBe(0);
          let covered = 0;
          for (let y = placed.box.y; y < placed.box.y + placed.box.size; y++)
            for (let x = placed.box.x; x < placed.box.x + placed.box.size; x++)
              if (map[y * code.size + x] !== FN.data) covered++;
          expect(covered, `v${version}${ecc} ${size}: function modules in the box`).toBe(0);
          const cleared = clearBox(code, placed.box);
          let changed = 0;
          for (let i = 0; i < code.modules.length; i++)
            if (map[i] !== FN.data && cleared.modules[i] !== code.modules[i]) changed++;
          expect(changed, `v${version}${ecc} ${size}: function modules changed`).toBe(0);
        }
      }
    }
  }, 60_000);

  it("places no logo where the middle holds a function pattern: version 1, 7 to 13, 21 to 27, 35 to 40", () => {
    expect(placeLogo(versionMatrix(1, "H"), "small")).toEqual({ ok: false, reason: "noRoom" });
    for (const version of [7, 13, 21, 27, 35, 40])
      expect(placeLogo(versionMatrix(version, "H"), "small")).toEqual({
        ok: false,
        reason: "noRoom",
      });
    expect(() => clearBox(versionMatrix(7, "H"), { x: 18, y: 18, size: 9 })).toThrow();
  });

  it("raises a box below the minimum to 5 modules where that fits, and only then says noRoom", () => {
    // Version 2 Small asks for 3 modules: it gets 5, the same box as Medium.
    const small = placeLogo(versionMatrix(2, "H"), "small");
    expect(small.ok && small.box).toEqual({ x: 10, y: 10, size: 5 });
    expect(small.ok && small.reduced).toBe(false);
    // Version 1: even 5 modules touch the format information, at every size and level.
    for (const ecc of ECC_LEVELS)
      for (const size of LOGO_SIZES)
        expect(placeLogo(versionMatrix(1, ecc), size)).toEqual({ ok: false, reason: "noRoom" });
    // Every size gets a logo or a reason, and noRoom never depends on the size chosen.
    for (let version = 1; version <= 40; version++) {
      const reasons = LOGO_SIZES.map((size) => {
        const placed = placeLogo(versionMatrix(version, "H"), size);
        return placed.ok ? "ok" : placed.reason;
      });
      expect(new Set(reasons.map((r) => r === "noRoom")).size, `v${version}`).toBe(1);
    }
  }, 60_000);

  it("limits the size by the error-correction level and exports the coverage", () => {
    const text = TEXTS[3] ?? "";
    const high = placeLogo(matrix(text, "H"), "large");
    expect(high.ok).toBe(true);
    if (high.ok) {
      expect(high.coverage).toBeLessThanOrEqual(MAX_SHARE);
      expect(coverage(matrix(text, "H"), high.box)).toBe(high.coverage);
    }
    expect(placeLogo(matrix(text, "L"), "large")).toEqual({ ok: false, reason: "noBudget" });
    const sides = LOGO_SIZES.map((size) => {
      const placed = placeLogo(matrix(text, "H"), size);
      return placed.ok ? placed.box.size : 0;
    });
    expect(sides).toEqual([...sides].sort((a, b) => a - b));
  });

  it("a logo over the limit really breaks the code: the budget is not a formality", () => {
    const code = matrix(TEXTS[2] ?? "", "M");
    const box = { x: 9, y: 9, size: code.size - 18 };
    expect(coverage(code, box)).toBeGreaterThan(1);
    const logo: PlacedLogo = { box, image: noiseLogo(64, 64) };
    expect(decode(png(code, { ...BASE, logo }, 512))).toBeNull();
  });

  // Per code, the distinct boxes; per box, every offered style with the two hardest realistic
  // pictures, every picture with square and circle corners, and noise with square corners.
  it.each(TEXTS)(
    "%s: every placed logo scans, for each level, box, style and picture",
    (text) => {
      const seen = new Set<string>();
      for (const ecc of ["H", "Q", "M", "L"] as const) {
        const code = matrix(text, ecc);
        for (const size of LOGO_SIZES) {
          const placed = placeLogo(code, size);
          if (!placed.ok || seen.has(`${ecc}${placed.box.size}`)) continue;
          seen.add(`${ecc}${placed.box.size}`);
          const check = (style: QrStyle, kind: string, image: LogoImage, width: number) => {
            const pixels = png(code, { ...BASE, style, logo: { box: placed.box, image } }, width);
            expect([pixels.bitDepth, pixels.colorType]).toEqual([8, 2]);
            const where = `v${code.version}${ecc} box ${placed.box.size} ${style.module}/${style.finderOuter} ${kind} ${width}`;
            expect(decode(pixels), where).toBe(text);
          };
          for (const style of OFFERED)
            for (const kind of ["stripes", "photo"])
              for (const width of [256, 768]) check(style, kind, LOGOS[kind] as LogoImage, width);
          for (const style of [OFFERED[0], OFFERED[2]] as QrStyle[])
            for (const [kind, image] of Object.entries(LOGOS)) check(style, kind, image, 1024);
          for (const width of [256, 512, 1024])
            check(SQUARE_STYLE, "noise", noiseLogo(48, 32, code.version), width);
        }
      }
      expect(seen.size).toBeGreaterThan(0);
    },
    // About 100 decodes per code; a busy machine needs the headroom.
    240_000,
  );

  it("embeds the logo in the SVG as a data URI and nothing else", () => {
    const code = matrix(TEXTS[1] ?? "", "H");
    const placed = placeLogo(code, "medium");
    if (!placed.ok) throw new Error("placed");
    const image = { ...noiseLogo(8, 8), dataUri: "data:image/png;base64,iVBORw0KGgo=" };
    const svg = renderSvg(code, { ...BASE, logo: { box: placed.box, image } });
    expect(svg).toMatch(
      /<image href="data:image\/png;base64,iVBORw0KGgo=" x="[\d.]+" y="[\d.]+" width="[\d.]+" height="[\d.]+"\/><\/svg>$/,
    );
    expect(svg.replace(/href="data:image\/png;base64,[^"]*"/, "")).not.toMatch(
      /href|<script|url\(/,
    );
  });
});

describe("logo warnings", () => {
  const code = matrix(TEXTS[3] ?? "", "H");
  const at = (logo: Parameters<typeof warnings>[4], round = false) =>
    warnings(code, "#000000", "#ffffff", 4, logo, round);

  it("warns above the safe share and not at or below it", () => {
    expect(at({ ok: true, coverage: SAFE_SHARE + 0.01, reduced: false })).toEqual(["logoCoverage"]);
    expect(at({ ok: true, coverage: SAFE_SHARE, reduced: false })).toEqual([]);
    expect(at({ ok: true, coverage: 0.1, reduced: true })).toEqual(["logoReduced"]);
    expect(at({ ok: true, coverage: 0.1, reduced: false }, true)).toEqual(["logoCorners"]);
    expect(at({ ok: false, reason: "noRoom" })).toEqual(["logoNoRoom"]);
    expect(at({ ok: false, reason: "noBudget" })).toEqual(["logoNoBudget"]);
    expect(at(null, true)).toEqual([]);
  });

  it("is reached by real placements: small at level H does not warn, large at level Q does", () => {
    const small = placeLogo(code, "small");
    expect(small.ok && small.coverage <= SAFE_SHARE).toBe(true);
    const large = placeLogo(matrix(TEXTS[3] ?? "", "Q"), "large");
    expect(large.ok && large.coverage > SAFE_SHARE).toBe(true);
    expect(SQUARE_STYLE.finderOuter).toBe("square");
  });
});
