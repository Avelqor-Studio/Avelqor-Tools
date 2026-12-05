/// <reference types="node" />
// The generated codes decode back to their payload. The decoder, jsQR, is a
// dev dependency used only here; it never ships. Each page type goes through both outputs: the SVG
// (its path is parsed back to pixels) and the pixels the PNG export paints.
import { describe, expect, it } from "vitest";
import { encodeContent, type QrFields, type QrType } from "./encode";
import { buildMatrix, ECC_LEVELS, type EccLevel, isDark } from "./matrix";
import { layout, PNG_SIZES, pngBytes } from "./png";
import { decode, decodePng } from "./qr-test-helpers";
import { darkPath, type RenderOptions, renderSvg } from "./render-svg";
import { contrastRatio, warnings } from "./warnings";

const FIELDS: QrFields = {
  url: "https://example.com/path?x=1&y=é",
  text: "مرحبا 👋 hello",
  emailTo: "ada@example.com",
  emailSubject: "Hello & welcome",
  emailBody: "Line 1\nLine 2",
  phoneNumber: "+1 555 010 9999",
  smsNumber: "+1 555 010 9999",
  smsMessage: "Meet at 5: bring tea",
  waNumber: "+44 7700 900123",
  waMessage: "Hello there",
  geoLatitude: "51.5007",
  geoLongitude: "-0.1246",
  wifiSsid: 'My;Net,work:"1"\\',
  wifiPassword: 'pa\\ss;word:,"x',
  wifiSecurity: "WPA",
  wifiHidden: true,
  vcFirstName: "سُليمان",
  vcLastName: "İbrahim, Ünal",
  vcOrganization: "Avelqor; Studio",
  vcJobTitle: "Director",
  vcPhone: "+90 212 555 0100",
  vcEmail: "hello@example.com",
  vcWebsite: "example.com",
  vcStreet: "Örnek Sokak 5",
  vcCity: "İstanbul",
  vcRegion: "",
  vcPostalCode: "34000",
  vcCountry: "Türkiye",
  vcNote: "Arabic: مرحبا\nSecond line",
};

const STYLE: RenderOptions = { foreground: "#000000", background: "#ffffff", quietZone: 4 };

/** The PNG export of a matrix, decoded to pixels. */
const rasterize = (matrix: Parameters<typeof pngBytes>[0], options: RenderOptions, width: number) =>
  decodePng(pngBytes(matrix, options, width));

/** Paints the SVG's own path back to pixels, so the file itself is what gets decoded. */
function pixelsFromSvg(svg: string, scale = 8) {
  const viewBox = /viewBox="0 0 (\d+) \d+"/.exec(svg);
  const total = Number(viewBox?.[1]);
  const width = total * scale;
  const data = new Uint8ClampedArray(width * width * 4).fill(255);
  const path = /<path fill="#000000" d="([^"]*)"/.exec(svg)?.[1] ?? "";
  for (const [, x, y, w] of path.matchAll(/M(\d+) (\d+)h(\d+)v1h-\d+z/g)) {
    for (let py = Number(y) * scale; py < (Number(y) + 1) * scale; py++) {
      for (let px = Number(x) * scale; px < (Number(x) + Number(w)) * scale; px++) {
        const at = (py * width + px) * 4;
        data[at] = data[at + 1] = data[at + 2] = 0;
      }
    }
  }
  return { data, width, height: width };
}

const TYPES = Object.keys({
  url: 0,
  text: 0,
  email: 0,
  phone: 0,
  sms: 0,
  whatsapp: 0,
  geo: 0,
  wifi: 0,
  vcard: 0,
}) as QrType[];

describe("generated codes decode to their payload", () => {
  it.each(TYPES)("%s: SVG and PNG pixels", (type) => {
    const encoded = encodeContent(type, FIELDS);
    if (!encoded.ok) throw new Error(`${type} did not encode: ${JSON.stringify(encoded.errors)}`);
    const matrix = buildMatrix(encoded.payload, "M");
    if (!matrix) throw new Error(`${type} is too long`);
    expect(decode(pixelsFromSvg(renderSvg(matrix, STYLE)))).toBe(encoded.payload);
    expect(decode(rasterize(matrix, STYLE, 800))).toBe(encoded.payload);
  });

  it("WiFi: every special character survives, and unescaping gives the original", () => {
    const encoded = encodeContent("wifi", FIELDS);
    if (!encoded.ok) throw new Error("wifi");
    const decoded =
      decode(rasterize(buildMatrix(encoded.payload, "Q") ?? fail(), STYLE, 800)) ?? "";
    expect(decoded).toBe(
      'WIFI:T:WPA;S:My\\;Net\\,work\\:\\"1\\"\\\\;P:pa\\\\ss\\;word\\:\\,\\"x;H:true;;',
    );
    // A scanner reads each field up to its first unescaped ';' and removes the backslashes.
    const field = (prefix: string) =>
      new RegExp(`(?:^|;)${prefix}:((?:\\\\.|[^;\\\\])*);`)
        .exec(decoded)?.[1]
        ?.replace(/\\(.)/g, "$1");
    expect(field("S")).toBe(FIELDS.wifiSsid);
    expect(field("P")).toBe(FIELDS.wifiPassword);
  });

  it("WiFi: a 64-digit hex key and an Arabic name of 32 bytes decode", () => {
    const key = "0123456789abcdef".repeat(4);
    const encoded = encodeContent("wifi", {
      ...FIELDS,
      wifiSsid: "ش".repeat(16),
      wifiPassword: key,
    });
    if (!encoded.ok) throw new Error("wifi");
    const decoded = decode(rasterize(buildMatrix(encoded.payload, "M") ?? fail(), STYLE, 800));
    expect(decoded).toBe(`WIFI:T:WPA;S:${"ش".repeat(16)};P:${key};H:true;;`);
  });

  it("vCard: Arabic and Turkish names decode as UTF-8, with CRLF line endings", () => {
    const encoded = encodeContent("vcard", FIELDS);
    if (!encoded.ok) throw new Error("vcard");
    const decoded =
      decode(rasterize(buildMatrix(encoded.payload, "L") ?? fail(), STYLE, 800)) ?? "";
    expect(decoded).toContain("N:İbrahim\\, Ünal;سُليمان;;;");
    expect(decoded).toContain("NOTE:Arabic: مرحبا\\nSecond line");
    expect(decoded.split("\r\n").slice(0, 2)).toEqual(["BEGIN:VCARD", "VERSION:3.0"]);
  });

  it.each(ECC_LEVELS)("level %s decodes", (ecc: EccLevel) => {
    const matrix = buildMatrix("https://example.com/ecc", ecc);
    if (!matrix) throw new Error("matrix");
    expect(matrix.ecc).toBe(ecc);
    expect(decode(rasterize(matrix, STYLE, 800))).toBe("https://example.com/ecc");
  });

  it("custom colors and a smaller quiet zone still decode", () => {
    const matrix = buildMatrix("colors", "M");
    if (!matrix) throw new Error("matrix");
    const style = { foreground: "#0b3d5c", background: "#fff8e1", quietZone: 2 };
    expect(decode(rasterize(matrix, style, 800))).toBe("colors");
  });
});

function fail(): never {
  throw new Error("matrix");
}

describe("matrix and SVG", () => {
  it("has the module count of the version and finder patterns in three corners", () => {
    const matrix = buildMatrix("HELLO", "M");
    if (!matrix) throw new Error("matrix");
    expect(matrix.version).toBe(1);
    expect(matrix.size).toBe(21);
    for (const [ox, oy] of [
      [0, 0],
      [14, 0],
      [0, 14],
    ] as const) {
      for (let i = 0; i < 7; i++) {
        // Outer ring of the 7x7 finder pattern is dark on all four edges.
        expect(isDark(matrix, ox + i, oy)).toBe(true);
        expect(isDark(matrix, ox + i, oy + 6)).toBe(true);
        expect(isDark(matrix, ox, oy + i)).toBe(true);
        expect(isDark(matrix, ox + 6, oy + i)).toBe(true);
      }
      expect(isDark(matrix, ox + 3, oy + 3)).toBe(true);
      expect(isDark(matrix, ox + 1, oy + 1)).toBe(false);
    }
    expect(buildMatrix("x".repeat(30), "L")?.version).toBe(2);
  });

  it("returns null for more data than a code holds", () => {
    expect(buildMatrix("x".repeat(3000), "H")).toBeNull();
  });

  it("writes a standalone SVG with a viewBox and no external references", () => {
    const matrix = buildMatrix("HELLO", "M");
    if (!matrix) throw new Error("matrix");
    const svg = renderSvg(matrix, STYLE);
    expect(svg).toMatch(/^<svg xmlns="http:\/\/www\.w3\.org\/2000\/svg" viewBox="0 0 29 29"/);
    expect(svg).not.toMatch(/href|<image|<script|<style|url\(|https?:\/\/(?!www\.w3\.org)/);
    expect(darkPath(matrix, 4).startsWith("M4 4h7v1h-7z")).toBe(true);
    expect(() => renderSvg(matrix, { ...STYLE, foreground: "red" })).toThrow();
  });

  it("is exactly the chosen size, with a whole number of pixels per module, centered", () => {
    const matrix = buildMatrix("HELLO", "M");
    if (!matrix) throw new Error("matrix");
    expect(layout(matrix, 4, 1024)).toEqual({ scale: 35, offset: 4, side: 1024 });
    expect(layout(matrix, 4, 256)).toEqual({ scale: 8, offset: 12, side: 256 });
    expect(layout(matrix, 4, 10).scale).toBe(1);
    for (const size of PNG_SIZES) {
      const bitmap = rasterize(matrix, STYLE, size);
      expect([bitmap.width, bitmap.height]).toEqual([size, size]);
      // The plain style stays a 1-bit indexed image of the code's two colors.
      expect([bitmap.bitDepth, bitmap.colorType]).toEqual([1, 3]);
      expect(Array.from(bitmap.data.slice(0, 4))).toEqual([255, 255, 255, 255]);
      expect(pngBytes(matrix, STYLE, size).length).toBeLessThan(((size * size) / 8) * 1.01 + 2000);
      // The padded picture still scans.
      expect(decode(bitmap)).toBe("HELLO");
    }
    // Rasterizes and decodes every PNG size: 1.4 s alone, over the 5 s default under the full
    // parallel suite on a busy machine.
  }, 20_000);
});

describe("warnings", () => {
  const matrix = buildMatrix("HELLO", "M");
  if (!matrix) throw new Error("matrix");
  it("does not warn for black on white with a quiet zone of 4", () => {
    expect(warnings(matrix, "#000000", "#ffffff", 4)).toEqual([]);
  });
  it("warns about low contrast, inverted colors and a small quiet zone", () => {
    expect(warnings(matrix, "#999999", "#ffffff", 4)).toEqual(["lowContrast"]);
    expect(warnings(matrix, "#ffffff", "#000000", 4)).toEqual(["inverted"]);
    expect(warnings(matrix, "#000000", "#ffffff", 2)).toEqual(["quietZone"]);
  });
  it("warns about a dense code and measures contrast on the WCAG scale", () => {
    const dense = buildMatrix("x".repeat(1500), "M");
    expect(dense?.version).toBeGreaterThanOrEqual(25);
    if (dense) expect(warnings(dense, "#000000", "#ffffff", 4)).toEqual(["dense"]);
    expect(contrastRatio("#000000", "#ffffff")).toBeCloseTo(21, 5);
  });
});
