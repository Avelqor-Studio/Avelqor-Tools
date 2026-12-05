import { describe, expect, it } from "vitest";
import { headerSize } from "./dimensions";
import { FORMATS, sniffImage } from "./formats";
import { flattenOnWhite, hasTransparency } from "./pixels";
import { jpegHead, pngHead, webpHead } from "./test-env";

const bytes = (...parts: (number[] | string)[]) =>
  Uint8Array.from(
    parts.flatMap((part) =>
      typeof part === "string" ? [...part].map((c) => c.charCodeAt(0)) : part,
    ),
  );

describe("headerSize", () => {
  it("reads PNG's IHDR", () => {
    expect(headerSize("png", pngHead(4032, 3024))).toEqual({ width: 4032, height: 3024 });
    expect(headerSize("png", pngHead(4032, 3024).subarray(0, 20))).toBeNull();
  });

  it("walks JPEG segments, fill bytes and tables to the SOF", () => {
    const app1 = [0xff, 0xe1, 0, 6, 1, 2, 3, 4];
    const dht = [0xff, 0xc4, 0, 4, 0, 0];
    const sof2 = [0xff, 0xc2, 0, 17, 8, 0x0b, 0xd0, 0x0f, 0xc0, 3];
    const jpeg = bytes([0xff, 0xd8], app1, [0xff], dht, sof2);
    expect(headerSize("jpeg", jpeg)).toEqual({ width: 4032, height: 3024 });
    expect(headerSize("jpeg", jpegHead(1, 65_535))).toEqual({ width: 1, height: 65_535 });
  });

  it("returns null for a JPEG without a readable SOF or with a zero height (DNL)", () => {
    expect(headerSize("jpeg", bytes([0xff, 0xd8, 0xff, 0xe0, 0, 16]))).toBeNull();
    expect(headerSize("jpeg", bytes([0xff, 0xd8, 0x00, 0x00]))).toBeNull();
    expect(headerSize("jpeg", jpegHead(100, 0))).toBeNull();
  });

  it("reads each WebP flavour (RFC 6386, RFC 9649)", () => {
    expect(headerSize("webp", webpHead(16_383, 1))).toEqual({ width: 16_383, height: 1 });
    expect(headerSize("webp", webpHead(1, 16_384))).toEqual({ width: 1, height: 16_384 });
    const lossy = bytes(
      "RIFF",
      [0, 0, 0, 0],
      "WEBPVP8 ",
      [0, 0, 0, 0, 0, 0, 0, 0x9d, 0x01, 0x2a],
      [0x80, 0x07, 0x38, 0x04],
    );
    expect(headerSize("webp", lossy)).toEqual({ width: 1920, height: 1080 });
    const extended = bytes(
      "RIFF",
      [0, 0, 0, 0],
      "WEBPVP8X",
      [10, 0, 0, 0, 0x10, 0, 0, 0],
      [0xbf, 0x0f, 0x00],
      [0xd7, 0x0b, 0x00],
    );
    expect(headerSize("webp", extended)).toEqual({ width: 4032, height: 3032 });
    expect(
      headerSize("webp", bytes("RIFF", [0, 0, 0, 0], "WEBPALPH", new Array(14).fill(0))),
    ).toBeNull();
  });
});

describe("format table", () => {
  it("sniffs every row by its own signature", () => {
    expect(sniffImage(jpegHead(1, 1))).toBe("jpeg");
    expect(sniffImage(pngHead(1, 1))).toBe("png");
    expect(sniffImage(webpHead(1, 1))).toBe("webp");
    expect(sniffImage(bytes("GIF88a"))).toBeNull();
    expect(FORMATS.jpeg).toMatchObject({
      mime: "image/jpeg",
      extension: "jpg",
      alpha: false,
      lossy: true,
    });
    expect(FORMATS.png).toMatchObject({ alpha: true, lossy: false });
  });
});

describe("pixels", () => {
  it("finds transparency and flattens it on white", () => {
    const data = Uint8ClampedArray.from([0, 0, 0, 255, 200, 100, 0, 128, 10, 20, 30, 0]);
    expect(hasTransparency(data)).toBe(true);
    flattenOnWhite(data);
    expect([...data]).toEqual([0, 0, 0, 255, 227, 177, 127, 255, 255, 255, 255, 255]);
    expect(hasTransparency(data)).toBe(false);
  });
});
