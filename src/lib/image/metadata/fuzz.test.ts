/// <reference types="node" />
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import type { Warning } from "./common";
import { crc32 } from "./crc32";
import { scanJpeg } from "./jpeg";
import { scanPng } from "./png";
import { readMetadata } from "./read";
import { stripJpeg } from "./strip-jpeg";
import { stripPng } from "./strip-png";
import { stripWebp } from "./strip-webp";
import { readTiff } from "./tiff";
import { scanWebp } from "./webp";

// Hostile-input checks over the committed fixtures. Every input must give a report without
// throwing and without the `internal-error` fallback (which would hide a parser bug).
//
// Truncation: every length for files up to 64 KiB; otherwise every length inside metadata units (all JPEG segments up to SOS, every PNG/RIFF
// chunk that is not image data). Inside image data (IDAT, entropy-coded data, VP8/VP8L/ALPH/
// ANMF) a cut makes the walker do the same single "unit past the end" check whatever the length,
// so those use a stride plus the first 64 bytes and ±16 bytes around each boundary. Truncated
// containers never hand a partial EXIF block to the TIFF reader, so readTiff gets its own
// every-length truncation test. Mutations target unit headers and the EXIF block, where a
// changed byte changes control flow.
const STRIDE = 997;
const SMALL = 64 * 1024;
const IMAGE_DATA = new Set(["entropy", "IDAT", "VP8 ", "VP8L", "ALPH", "ANMF", "trailer"]);
const NAMES = ["png-exif-xmp-icc.png", "webp-exif-xmp-icc.webp", "jpeg-c2pa.jpg", "png-c2pa.png"];

interface Fixture {
  readonly name: string;
  readonly bytes: Uint8Array;
  /** Every length in these [start, end) ranges is a truncation case. */
  readonly metadata: readonly (readonly [number, number])[];
  /** Unit headers, boundaries and the EXIF block: mutation targets and extra truncation cases. */
  readonly structured: readonly (readonly [number, number])[];
  /** The EXIF TIFF block, if any. */
  readonly tiff: readonly [number, number] | null;
}

function fixture(name: string): Fixture {
  const bytes = new Uint8Array(readFileSync(`tests/fixtures/images/synthetic/${name}`));
  const units = name.endsWith(".jpg")
    ? scanJpeg(bytes).units
    : name.endsWith(".png")
      ? scanPng(bytes).units
      : scanWebp(bytes).units;
  const metadata: [number, number][] = [];
  const structured: [number, number][] = [];
  let tiff: [number, number] | null = null;
  for (const unit of units) {
    structured.push([unit.offset, Math.min(unit.dataOffset + 64, unit.end)]);
    structured.push([Math.max(unit.end - 16, 0), Math.min(unit.end + 16, bytes.length)]);
    const kind = "kind" in unit ? unit.kind : "type" in unit ? unit.type : unit.fourcc;
    if (!IMAGE_DATA.has(kind)) metadata.push([unit.offset, unit.end]);
    if (kind === "exif") tiff = [unit.dataOffset + 6, unit.dataOffset + unit.dataLength];
    if (kind === "eXIf" || kind === "EXIF")
      tiff = [unit.dataOffset, unit.dataOffset + unit.dataLength];
  }
  if (tiff) structured.push(tiff);
  return { name, bytes, metadata, structured, tiff };
}

const fixtures = NAMES.map(fixture);

/** Every proper-prefix length to test for one fixture. */
function truncationLengths({ bytes, metadata, structured }: Fixture): number[] {
  const lengths = new Set<number>();
  // Small files (the WebP fixture): every length.
  if (bytes.length <= SMALL) for (let n = 0; n < bytes.length; n++) lengths.add(n);
  for (const [start, end] of [...metadata, ...structured]) {
    for (let n = start; n < end; n++) lengths.add(n);
  }
  for (let n = 0; n < bytes.length; n += STRIDE) lengths.add(n);
  lengths.delete(bytes.length);
  return [...lengths].filter((n) => n < bytes.length).sort((a, b) => a - b);
}

const problems = (warnings: readonly Warning[]) =>
  warnings.filter((warning) => warning.code === "internal-error");

// Deterministic PRNG (mulberry32) so a failure reproduces.
function random(seed: number): () => number {
  let state = seed;
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4_294_967_296;
  };
}

describe.each(fixtures)("fuzz: $name", (item) => {
  it("every prefix gives an incomplete report without throwing", () => {
    // The fixture sits at byteOffset 3 inside a larger buffer that still holds the rest of the
    // file, so reading past a view's end would see plausible data instead of failing.
    const host = new Uint8Array(item.bytes.length + 3);
    host.set(item.bytes, 3);
    const lengths = truncationLengths(item);
    const failures: string[] = [];
    for (const n of lengths) {
      const report = readMetadata(host.subarray(3, 3 + n));
      if (report.complete || problems(report.warnings).length > 0) failures.push(`length ${n}`);
    }
    expect(lengths[0]).toBe(0);
    expect(failures).toEqual([]);
  });

  it("survives 2,000 seeded byte mutations in structured regions", () => {
    const next = random(0x5eed + item.bytes.length);
    const work = item.bytes.slice();
    const failures: string[] = [];
    const total = item.structured.reduce((sum, [start, end]) => sum + end - start, 0);
    for (let round = 0; round < 2000; round++) {
      const changed: [number, number][] = [];
      const flips = 1 + Math.floor(next() * 4);
      for (let k = 0; k < flips; k++) {
        let pick = Math.floor(next() * total);
        let at = 0;
        for (const [start, end] of item.structured) {
          if (pick < end - start) {
            at = start + pick;
            break;
          }
          pick -= end - start;
        }
        changed.push([at, work[at] ?? 0]);
        work[at] = Math.floor(next() * 256);
      }
      const report = readMetadata(work);
      if (problems(report.warnings).length > 0) failures.push(`round ${round}`);
      for (const [at, original] of changed.reverse()) work[at] = original;
    }
    expect(failures).toEqual([]);
  });
});

describe.each(fixtures.filter((item) => item.tiff !== null))("fuzz: $name EXIF", (item) => {
  it("readTiff survives every truncation of the EXIF block", () => {
    const [start, end] = item.tiff ?? [0, 0];
    for (let n = 0; n <= end - start; n++) {
      const warnings: Warning[] = [];
      readTiff(item.bytes, start, n, warnings);
      if (n < 8) expect(warnings.map((warning) => warning.code)).toEqual(["truncated"]);
    }
  });
});

describe("fuzz: random bodies after valid signatures", () => {
  const signatures = [
    [0xff, 0xd8, 0xff],
    [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a],
    [0x52, 0x49, 0x46, 0x46, 0x40, 0, 0, 0, 0x57, 0x45, 0x42, 0x50],
  ];
  it.each(signatures)("never throws or hits the fallback (%#)", (...signature) => {
    const next = random(signature.length);
    for (let round = 0; round < 1000; round++) {
      const body = Uint8Array.from({ length: Math.floor(next() * 600) }, () =>
        // Bias towards marker bytes so walkers get past the first unit.
        next() < 0.2 ? 0xff : Math.floor(next() * 256),
      );
      const bytes = new Uint8Array(signature.length + body.length);
      bytes.set(signature);
      bytes.set(body, signature.length);
      expect(problems(readMetadata(bytes).warnings)).toEqual([]);
    }
  });
});

// The strippers over the same inputs: a prefix is always refused, a mutation is
// refused or gives a clean output, and the internal-error fallback never fires. PNG mutations
// get their CRCs recomputed in every other round, so they reach past the CRC check.
const strippers = {
  jpg: stripJpeg,
  png: stripPng,
  webp: stripWebp,
} as const;

function stripperOf(name: string) {
  return strippers[name.slice(name.lastIndexOf(".") + 1) as keyof typeof strippers];
}

function fixPngCrcs(bytes: Uint8Array): void {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  for (let p = 8; p + 12 <= bytes.length; ) {
    const size = view.getUint32(p);
    if (p + 12 + size > bytes.length) return;
    view.setUint32(p + 8 + size, crc32(bytes, p + 4, p + 8 + size));
    p += size + 12;
  }
}

describe.each(fixtures)("fuzz: strip $name", (item) => {
  const strip = stripperOf(item.name);

  // About 240,000 prefixes for jpeg-c2pa.jpg: several seconds when the suite runs in parallel.
  it("refuses every prefix without throwing", { timeout: 60_000 }, () => {
    const failures: string[] = [];
    for (const n of truncationLengths(item)) {
      const result = strip(item.bytes.subarray(0, n));
      if (result.ok || result.code === "internal-error") failures.push(`length ${n}`);
    }
    expect(failures).toEqual([]);
  });

  it("refuses or cleans 2,000 seeded byte mutations in structured regions", {
    timeout: 60_000,
  }, () => {
    const next = random(0xc1ea + item.bytes.length);
    const failures: string[] = [];
    let outputs = 0;
    const total = item.structured.reduce((sum, [start, end]) => sum + end - start, 0);
    for (let round = 0; round < 2000; round++) {
      const work = item.bytes.slice();
      for (let k = 1 + Math.floor(next() * 4); k > 0; k--) {
        let pick = Math.floor(next() * total);
        for (const [start, end] of item.structured) {
          if (pick < end - start) {
            work[start + pick] = Math.floor(next() * 256);
            break;
          }
          pick -= end - start;
        }
      }
      if (item.name.endsWith(".png") && round % 2 === 0) fixPngCrcs(work);
      const result = strip(work);
      if (!result.ok) {
        if (result.code === "internal-error") failures.push(`round ${round}: ${result.detail}`);
        continue;
      }
      outputs++;
      const report = readMetadata(result.bytes);
      const clean =
        report.complete &&
        report.xmp === null &&
        report.c2pa === null &&
        !report.iptc &&
        report.comments.length === 0 &&
        report.pngTime === null &&
        report.trailer === null &&
        (report.exif === null || (report.exif.make === null && report.exif.gps === null));
      if (!clean) failures.push(`round ${round}: output not clean`);
    }
    expect(failures).toEqual([]);
    expect(outputs).toBeGreaterThan(0);
  });
});

describe("fuzz: strip random bodies after valid signatures", () => {
  const cases = [
    ["png", [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]],
    ["webp", [0x52, 0x49, 0x46, 0x46, 0x40, 0, 0, 0, 0x57, 0x45, 0x42, 0x50]],
  ] as const;
  it.each(cases)("%s: never throws or hits the fallback", (format, signature) => {
    const next = random(signature.length * 7);
    for (let round = 0; round < 1000; round++) {
      const body = Uint8Array.from({ length: Math.floor(next() * 600) }, () =>
        Math.floor(next() * 256),
      );
      const bytes = new Uint8Array(signature.length + body.length);
      bytes.set(signature);
      bytes.set(body, signature.length);
      const result = strippers[format](bytes);
      expect(result.ok || result.code !== "internal-error").toBe(true);
    }
  });
});
