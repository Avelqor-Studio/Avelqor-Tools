import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { HEADER_BYTES, headerSize } from "../../lib/image/dimensions";
import { logoHeaderSize, sniff } from "./logo-file";

// The logo reader's own header parser must agree with the site's (src/lib/image/dimensions.ts).
const FIXTURES = [
  "converters/photo.jpg",
  "converters/jpeg-exif-gps.jpg",
  "device/iphone-jpeg-gps.jpg",
  "synthetic/jpeg-c2pa.jpg",
  "converters/photo-alpha.png",
  "converters/png-alpha-text.png",
  "synthetic/png-exif-xmp-icc.png",
  "converters/photo.webp",
  "converters/photo-alpha.webp",
  "converters/webp-alpha-exif.webp",
  "converters/webp-animated.webp",
  "synthetic/webp-exif-xmp-icc.webp",
];

describe("logoHeaderSize", () => {
  it.each(FIXTURES)("reads %s like dimensions.ts", (name) => {
    const head = new Uint8Array(readFileSync(`tests/fixtures/images/${name}`)).subarray(
      0,
      HEADER_BYTES,
    );
    const format = sniff(head);
    expect(format).not.toBeNull();
    if (!format) return;
    const size = logoHeaderSize(format, head);
    expect(size).not.toBeNull();
    expect(size).toEqual(headerSize(format, head));
  });

  it("finds no size in a truncated header", () => {
    const head = new Uint8Array(
      readFileSync("tests/fixtures/images/converters/photo.jpg"),
    ).subarray(0, 40);
    expect(logoHeaderSize("jpeg", head)).toBeNull();
    expect(logoHeaderSize("png", head.subarray(0, 10))).toBeNull();
  });
});
