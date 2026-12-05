import { describe, expect, it } from "vitest";
import {
  MAX_INPUT_BYTES,
  MAX_IRB_RESOURCES,
  MAX_TRAILER_IMAGES,
  MAX_XMP_SEARCH_BYTES,
} from "./common";
import { readMetadata, sniffFormat } from "./read";
import {
  ascii,
  buildTiff,
  concat,
  exifSegment,
  extendedXmpSegments,
  gpsEntries,
  itxt,
  JFIF,
  jpeg,
  jumbfBox,
  jumbfSegments,
  mpfJpeg,
  orientationTiff,
  photoshopSegment,
  png,
  pngChunk,
  riffChunk,
  segment,
  VP8L,
  vp8x,
  webp,
  xmpPacket,
  xmpSegment,
} from "./test-builders";

const codes = (bytes: Uint8Array) => readMetadata(bytes).warnings.map((warning) => warning.code);
const gpsXmp = (lat: string, lon: string) =>
  xmpPacket(
    "",
    `xmlns:exif="http://ns.adobe.com/exif/1.0/" exif:GPSLatitude="${lat}" exif:GPSLongitude="${lon}"`,
  );

describe("readMetadata: format", () => {
  it("sniffs by signature", () => {
    expect(sniffFormat(jpeg([]))).toBe("jpeg");
    expect(sniffFormat(png([]))).toBe("png");
    expect(sniffFormat(webp([]))).toBe("webp");
    expect(sniffFormat(ascii("GIF89a"))).toBeNull();
  });

  it("reports unknown and empty input as unsupported and incomplete", () => {
    for (const bytes of [new Uint8Array(0), ascii("GIF89a")]) {
      expect(readMetadata(bytes)).toMatchObject({ format: null, complete: false });
      expect(codes(bytes)).toEqual(["unsupported"]);
    }
  });

  it(`does not scan input over ${MAX_INPUT_BYTES} bytes`, () => {
    // Only byteLength is read before the limit check; no 256 MiB allocation needed.
    const huge = { byteLength: MAX_INPUT_BYTES + 1 } as Uint8Array;
    expect(readMetadata(huge)).toMatchObject({
      format: null,
      complete: false,
      warnings: [{ code: "limit" }],
    });
  });

  it("honours a subarray's byteOffset", () => {
    const file = jpeg([exifSegment(orientationTiff(8, "MM"))]);
    const host = concat(new Uint8Array(7), file, new Uint8Array(7));
    expect(readMetadata(host.subarray(7, 7 + file.length)).exif?.orientation).toBe(8);
  });
});

describe("readMetadata: JPEG", () => {
  for (const byteOrder of ["II", "MM"] as const) {
    it.each([1, 2, 3, 4, 5, 6, 7, 8])(
      `reads Orientation %i from APP1 (${byteOrder})`,
      (orientation) => {
        const report = readMetadata(
          jpeg([JFIF, exifSegment(orientationTiff(orientation, byteOrder))]),
        );
        expect(report).toMatchObject({
          complete: true,
          warnings: [],
          exif: { orientation, byteOrder },
        });
      },
    );
  }

  it("reads GPS from EXIF and XMP", () => {
    const tiff = buildTiff({
      byteOrder: "MM",
      ifd0: [],
      gps: gpsEntries(41.890251, 12.492373, 21),
    });
    const report = readMetadata(
      jpeg([exifSegment(tiff), xmpSegment(gpsXmp("41,53.4151N", "12,29.5424E"))]),
    );
    expect(report.complete).toBe(true);
    expect(report.exif?.gps?.position?.latitude).toBeCloseTo(41.890251, 5);
    expect(report.xmp?.position?.latitude).toBeCloseTo(41.890252, 5);
    expect(report.xmp?.position?.longitude).toBeCloseTo(12.492373, 5);
  });

  it("reads XMP GPS in element form and DDD,MM,SSk form", () => {
    const body =
      '<exif:GPSLatitude xmlns:exif="http://ns.adobe.com/exif/1.0/">33,51,24.42S</exif:GPSLatitude>' +
      "<exif:GPSLongitude>151,12,55.07E</exif:GPSLongitude>";
    const report = readMetadata(jpeg([xmpSegment(xmpPacket(body))]));
    expect(report.xmp?.position?.latitude).toBeCloseTo(-33.856783, 5);
    expect(report.xmp?.position?.longitude).toBeCloseTo(151.215297, 5);
  });

  it("warns on an unreadable XMP GPS value", () => {
    const report = readMetadata(jpeg([xmpSegment(gpsXmp("north", "12,29.5424E"))]));
    expect(report.xmp?.position).toBeNull();
    expect(report.warnings.map((warning) => warning.code)).toEqual(["malformed"]);
  });

  it("reads extended XMP split over two segments, including GPS in a part", () => {
    const extended = gpsXmp("48,51.4933N", "2,17.6700E");
    const report = readMetadata(jpeg(extendedXmpSegments(extended, 2)));
    expect(report.complete).toBe(true);
    expect(report.xmp).toMatchObject({ packets: 1, extendedParts: 2, extendedComplete: true });
    expect(report.xmp?.position?.latitude).toBeCloseTo(48.858222, 5);
  });

  it("flags extended XMP with a missing part", () => {
    const [main, first] = extendedXmpSegments(gpsXmp("1,0N", "2,0E"), 3);
    const report = readMetadata(jpeg([main ?? new Uint8Array(), first ?? new Uint8Array()]));
    expect(report.xmp).toMatchObject({ extendedParts: 1, extendedComplete: false });
  });

  it("flags a too-short extended XMP segment", () => {
    const short = segment(
      0xe1,
      concat(ascii("http://ns.adobe.com/xmp/extension/\0"), ascii("ABC")),
    );
    const report = readMetadata(jpeg([short]));
    expect(report.xmp?.extendedComplete).toBe(false);
    expect(report.complete).toBe(false);
  });

  it("detects IPTC only in an IPTC-NAA resource", () => {
    expect(readMetadata(jpeg([photoshopSegment("Avelqor Studio")]))).toMatchObject({
      iptc: true,
      complete: true,
    });
    expect(readMetadata(jpeg([photoshopSegment(null)]))).toMatchObject({
      iptc: false,
      complete: true,
    });
  });

  it("reports a malformed Photoshop resource and tolerates zero padding", () => {
    const padded = segment(0xed, concat(ascii("Photoshop 3.0\0"), new Uint8Array(6)));
    expect(readMetadata(jpeg([padded])).complete).toBe(true);
    const bad = segment(0xed, concat(ascii("Photoshop 3.0\0"), ascii("XXXXXXXXXXXX")));
    expect(codes(jpeg([bad]))).toEqual(["malformed"]);
    const overlong = segment(
      0xed,
      concat(ascii("Photoshop 3.0\x008BIM"), [4, 4, 0, 0, 0, 0, 1, 0]),
    );
    expect(codes(jpeg([overlong]))).toEqual(["malformed"]);
  });

  it(`reads at most ${MAX_IRB_RESOURCES} Photoshop resources`, () => {
    const resource = concat(ascii("8BIM"), [0x03, 0xed, 0, 0, 0, 0, 0, 0]);
    const many = Array.from({ length: MAX_IRB_RESOURCES + 1 }, () => resource);
    const report = readMetadata(jpeg([segment(0xed, concat(ascii("Photoshop 3.0\0"), ...many))]));
    expect(report.warnings.map((warning) => warning.code)).toEqual(["limit"]);
  });

  it("reads a C2PA store over APP11 packets and rejects gaps", () => {
    const box = jumbfBox(true, new Uint8Array(300));
    const packets = jumbfSegments(1, box, 100);
    expect(packets).toHaveLength(4);
    expect(readMetadata(jpeg(packets)).c2pa).toEqual({
      units: 4,
      bytes: box.length,
      complete: true,
    });

    const missing = readMetadata(
      jpeg([packets[0], packets[1], packets[3]].filter((p) => p !== undefined)),
    );
    expect(missing.c2pa?.complete).toBe(false);
    expect(missing.warnings.map((warning) => warning.code)).toEqual(["nonstandard"]);

    const apart = readMetadata(
      jpeg([packets[0], segment(0xfe, []), ...packets.slice(1)].filter((p) => p !== undefined)),
    );
    expect(apart.c2pa?.complete).toBe(false);
  });

  it("ignores APP11 JUMBF that is not C2PA", () => {
    expect(readMetadata(jpeg(jumbfSegments(1, jumbfBox(false, ascii("{}")), 100))).c2pa).toBeNull();
  });

  it("flags a remote C2PA manifest in XMP", () => {
    const xmp = xmpPacket(
      "",
      'xmlns:dcterms="http://purl.org/dc/terms/" dcterms:provenance="https://example.com/m.c2pa"',
    );
    expect(readMetadata(jpeg([xmpSegment(xmp)])).xmp?.c2paRemote).toBe(true);
  });

  it("lists COM comments and flags MPF", () => {
    const report = readMetadata(
      jpeg([
        segment(0xfe, ascii("hi")),
        segment(0xe2, concat(ascii("MPF\0"), orientationTiff(1, "MM"))),
      ]),
    );
    expect(report.comments).toEqual([{ source: "jpeg-com", keyword: null, offset: 2 }]);
    expect(report.mpf).toBe(true);
  });

  it("reads only the first of two EXIF blocks and says so", () => {
    const report = readMetadata(
      jpeg([exifSegment(orientationTiff(3, "II")), exifSegment(orientationTiff(6, "II"))]),
    );
    expect(report.exif?.orientation).toBe(3);
    expect(report.complete).toBe(false);
    expect(report.warnings.map((warning) => warning.code)).toEqual(["duplicate"]);
  });

  it("reads the MPF secondary image after EOI, one level deep", () => {
    const tiff = buildTiff({ byteOrder: "MM", ifd0: [], gps: gpsEntries(1.5, 2.5) });
    const secondary = jpeg([exifSegment(tiff), xmpSegment(xmpPacket(""))]);
    const report = readMetadata(mpfJpeg([exifSegment(orientationTiff(1, "MM"))], secondary));
    expect(report.mpf).toBe(true);
    expect(report.exif?.gps).toBeNull();
    expect(report.trailer).toEqual({
      bytes: secondary.length,
      images: 1,
      exif: true,
      gps: true,
      xmp: true,
    });
    expect(report.complete).toBe(true);
  });

  it("reports a non-JPEG trailer without reading it", () => {
    const report = readMetadata(concat(jpeg([]), ascii("junk")));
    expect(report.trailer).toEqual({ bytes: 4, images: 0, exif: false, gps: false, xmp: false });
    expect(report.complete).toBe(true);
  });

  it(`reads at most ${MAX_TRAILER_IMAGES} images after EOI`, () => {
    const tiny = jpeg([]);
    const file = concat(tiny, ...Array.from({ length: MAX_TRAILER_IMAGES + 1 }, () => tiny));
    const report = readMetadata(file);
    expect(report.trailer?.images).toBe(MAX_TRAILER_IMAGES);
    expect(report.warnings.map((warning) => warning.code)).toContain("limit");
    expect(report.complete).toBe(false);
  });
});

describe("readMetadata: PNG", () => {
  it("flags sRGB instead of iCCP", () => {
    expect(readMetadata(png([pngChunk("sRGB", [0])]))).toMatchObject({
      srgb: true,
      icc: false,
      complete: true,
    });
  });

  it("reads eXIf and tolerates a stray Exif prefix", () => {
    const tiff = orientationTiff(5, "II");
    expect(readMetadata(png([pngChunk("eXIf", tiff)]))).toMatchObject({
      exif: { orientation: 5 },
      warnings: [],
    });
    const prefixed = readMetadata(png([pngChunk("eXIf", concat(ascii("Exif\0\0"), tiff))]));
    expect(prefixed).toMatchObject({ exif: { orientation: 5 }, complete: true });
    expect(prefixed.warnings.map((warning) => warning.code)).toEqual(["nonstandard"]);
  });

  it("reads uncompressed iTXt XMP and lists other text chunks as comments", () => {
    const report = readMetadata(
      png(
        [
          itxt("XML:com.adobe.xmp", ascii(gpsXmp("10,30.0000N", "20,15.0000W"))),
          pngChunk("tEXt", ascii("Author\0me")),
        ],
        [itxt("Comment", ascii("x"))],
      ),
    );
    expect(report.complete).toBe(true);
    expect(report.xmp?.position).toEqual({ latitude: 10.5, longitude: -20.25 });
    expect(report.comments.map((comment) => comment.keyword)).toEqual(["Author", "Comment"]);
  });

  it("does not inflate compressed XMP or raw EXIF profiles, and says so", () => {
    const report = readMetadata(
      png([
        itxt("XML:com.adobe.xmp", [0x78, 0x9c], true),
        pngChunk("zTXt", concat(ascii("Raw profile type exif\0"), [0, 0x78, 0x9c])),
        pngChunk("zTXt", concat(ascii("Raw profile type iptc\0"), [0, 0x78, 0x9c])),
        pngChunk("zTXt", concat(ascii("Raw profile type xmp\0"), [0, 0x78, 0x9c])),
      ]),
    );
    expect(report).toMatchObject({
      iptc: true,
      xmp: { packets: 2, compressed: true },
      comments: [],
      complete: false,
    });
    expect(report.warnings.map((warning) => warning.code)).toEqual([
      "unsupported",
      "unsupported",
      "unsupported",
    ]);
  });

  it("reports malformed text chunks", () => {
    expect(codes(png([pngChunk("tEXt", ascii("no-terminator"))]))).toEqual(["malformed"]);
    expect(codes(png([pngChunk("iTXt", ascii("key\0\0\0lang"))]))).toEqual(["malformed"]);
  });

  it(`searches at most ${MAX_XMP_SEARCH_BYTES} bytes of XMP`, () => {
    const big = itxt("XML:com.adobe.xmp", new Uint8Array(MAX_XMP_SEARCH_BYTES + 1).fill(0x20));
    expect(codes(png([big]))).toEqual(["limit"]);
  });

  it("reads a caBX C2PA store and flags one that is not whole", () => {
    const box = jumbfBox(true, ascii("{}"));
    expect(readMetadata(png([pngChunk("caBX", box)])).c2pa).toEqual({
      units: 1,
      bytes: box.length,
      complete: true,
    });
    const cut = readMetadata(png([pngChunk("caBX", box.subarray(0, -1))]));
    expect(cut.c2pa?.complete).toBe(false);
    expect(cut.warnings.map((warning) => warning.code)).toEqual(["nonstandard"]);
  });

  it("formats tIME and ignores a malformed one", () => {
    expect(readMetadata(png([], [pngChunk("tIME", [0x07, 0xea, 1, 2, 3, 4, 5])])).pngTime).toBe(
      "2026-01-02 03:04:05",
    );
    expect(readMetadata(png([], [pngChunk("tIME", [1])])).pngTime).toBeNull();
  });
});

describe("readMetadata: WebP", () => {
  it("reads EXIF, XMP, ICCP and a C2PA chunk", () => {
    const tiff = buildTiff({ byteOrder: "II", ifd0: [], gps: gpsEntries(-1, -2) });
    const report = readMetadata(
      webp([
        vp8x(0x2c),
        riffChunk("ICCP", new Uint8Array(4)),
        riffChunk("VP8L", VP8L),
        riffChunk("EXIF", tiff),
        riffChunk("XMP ", ascii(xmpPacket(""))),
        riffChunk("C2PA", jumbfBox(true, ascii("{}"))),
      ]),
    );
    expect(report).toMatchObject({
      complete: true,
      warnings: [],
      icc: true,
      xmp: { packets: 1 },
      c2pa: { complete: true },
    });
    expect(report.exif?.gps?.position).toEqual({ latitude: -1, longitude: -2 });
  });

  it("warns when VP8X flags do not match the chunks", () => {
    const file = webp([vp8x(0x2c), riffChunk("VP8L", VP8L)]);
    expect(codes(file)).toEqual(["nonstandard", "nonstandard", "nonstandard"]);
    expect(readMetadata(file).complete).toBe(true);
  });

  it("tolerates an Exif prefix in the EXIF chunk", () => {
    const report = readMetadata(
      webp([
        vp8x(0x08),
        riffChunk("VP8L", VP8L),
        riffChunk("EXIF", concat(ascii("Exif\0\0"), orientationTiff(7, "MM"))),
      ]),
    );
    expect(report.exif?.orientation).toBe(7);
    expect(report.warnings.map((warning) => warning.code)).toEqual(["nonstandard"]);
  });
});
