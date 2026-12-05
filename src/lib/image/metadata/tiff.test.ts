import { describe, expect, it } from "vitest";
import { MAX_IFD_ENTRIES, MAX_STRING_BYTES, type Warning } from "./common";
import {
  ASCII,
  BYTE,
  buildTiff,
  concat,
  gpsEntries,
  LONG,
  orientationTiff,
  SHORT,
  type TiffEntry,
  type TiffSpec,
  UNDEFINED,
  UTF8,
} from "./test-builders";
import { readTiff } from "./tiff";

const read = (tiff: Uint8Array) => {
  const warnings: Warning[] = [];
  const info = readTiff(tiff, 0, tiff.length, warnings);
  return { info, warnings, codes: warnings.map((warning) => warning.code) };
};

const spec = (overrides: Partial<TiffSpec>): TiffSpec => ({
  byteOrder: "II",
  ifd0: [],
  ...overrides,
});

describe("readTiff: header", () => {
  it.each(["II", "MM"] as const)("reads byte order %s", (byteOrder) => {
    expect(read(buildTiff(spec({ byteOrder }))).info.byteOrder).toBe(byteOrder);
  });

  it("rejects short, unknown-order, BigTIFF and wrong-magic headers without throwing", () => {
    expect(read(new Uint8Array([0x49, 0x49, 42])).codes).toEqual(["truncated"]);
    expect(read(new Uint8Array(8).fill(0x41)).codes).toEqual(["malformed"]);
    expect(read(new Uint8Array([0x49, 0x49, 43, 0, 8, 0, 0, 0])).codes).toEqual(["unsupported"]);
    expect(read(new Uint8Array([0x4d, 0x4d, 0, 41, 0, 0, 0, 8])).codes).toEqual(["malformed"]);
  });

  it("reads only the block it is given, at absolute offsets", () => {
    const tiff = orientationTiff(6, "MM");
    const host = concat(new Uint8Array(100), tiff, new Uint8Array(50));
    const warnings: Warning[] = [];
    expect(readTiff(host, 100, tiff.length, warnings).orientation).toBe(6);
    expect(warnings).toEqual([]);
  });
});

describe("readTiff: Orientation", () => {
  for (const byteOrder of ["II", "MM"] as const) {
    it.each([1, 2, 3, 4, 5, 6, 7, 8])(`reads Orientation %i (${byteOrder})`, (orientation) => {
      const { info, warnings } = read(orientationTiff(orientation, byteOrder));
      expect(info.orientation).toBe(orientation);
      expect(info.make).toBe("Avelqor");
      expect(warnings).toEqual([]);
    });
  }

  it.each([0, 9, 65535])("reports out-of-range Orientation %i as nonstandard", (orientation) => {
    const { info, codes } = read(orientationTiff(orientation, "II"));
    expect(info.orientation).toBe(orientation);
    expect(codes).toEqual(["nonstandard"]);
  });

  it("reads a LONG Orientation", () => {
    const tiff = buildTiff(spec({ ifd0: [{ tag: 0x0112, type: LONG, value: [3] }] }));
    expect(read(tiff).info.orientation).toBe(3);
  });
});

describe("readTiff: text fields", () => {
  const ucs2 = (text: string) =>
    new Uint8Array(new Uint16Array([...text].map((c) => c.charCodeAt(0)).concat(0)).buffer);

  it("reads device, date, author and serial fields", () => {
    const { info, warnings } = read(
      buildTiff(
        spec({
          byteOrder: "MM",
          ifd0: [
            { tag: 0x010e, type: ASCII, value: "A description" },
            { tag: 0x010f, type: ASCII, value: "Make  " },
            { tag: 0x0110, type: ASCII, value: "Model" },
            { tag: 0x0131, type: ASCII, value: "Software 1.0" },
            { tag: 0x0132, type: ASCII, value: "2026:01:02 03:04:05" },
            { tag: 0x013b, type: UTF8, value: "Süleyman İbrahim" },
            { tag: 0x8298, type: ASCII, value: "Photographer\0Editor" },
            { tag: 0x9c9d, type: BYTE, value: ucs2("Süleyman İbrahim") },
          ],
          exif: [
            { tag: 0x9003, type: ASCII, value: "2026:01:02 03:04:05" },
            { tag: 0x9004, type: ASCII, value: "2026:01:02 03:04:06" },
            { tag: 0x9011, type: ASCII, value: "+03:00" },
            { tag: 0x927c, type: UNDEFINED, value: new Uint8Array(20) },
            {
              tag: 0x9286,
              type: UNDEFINED,
              value: concat(
                new TextEncoder().encode("ASCII\0\0\0"),
                new TextEncoder().encode("hello"),
              ),
            },
            { tag: 0xa430, type: ASCII, value: "Owner" },
            { tag: 0xa431, type: ASCII, value: "BODY123" },
            { tag: 0xa435, type: ASCII, value: "LENS456" },
          ],
        }),
      ),
    );
    expect(warnings).toEqual([]);
    expect(info).toMatchObject({
      imageDescription: "A description",
      make: "Make",
      model: "Model",
      software: "Software 1.0",
      dateTime: "2026:01:02 03:04:05",
      artist: "Süleyman İbrahim",
      copyright: "Photographer; Editor",
      xpAuthor: "Süleyman İbrahim",
      dateTimeOriginal: "2026:01:02 03:04:05",
      dateTimeDigitized: "2026:01:02 03:04:06",
      offsetTimeOriginal: "+03:00",
      makerNote: true,
      userComment: true,
      ownerName: "Owner",
      bodySerialNumber: "BODY123",
      lensSerialNumber: "LENS456",
    });
  });

  it("decodes UTF-8 written as ASCII type (as phones do) and keeps case", () => {
    const tiff = buildTiff(spec({ ifd0: [{ tag: 0x013b, type: ASCII, value: "" }] }));
    // Patch in UTF-8 bytes for the ASCII value.
    const name = new TextEncoder().encode("Süleyman İbrahim\0");
    const withName = buildTiff(spec({ ifd0: [{ tag: 0x013b, type: ASCII, value: name }] }));
    expect(read(tiff).info.artist).toBeNull();
    expect(read(withName).info.artist).toBe("Süleyman İbrahim");
  });

  it("treats a UserComment of NULs and spaces, and empty strings, as absent", () => {
    const { info } = read(
      buildTiff(
        spec({
          ifd0: [{ tag: 0x010f, type: ASCII, value: "   " }],
          exif: [
            {
              tag: 0x9286,
              type: UNDEFINED,
              value: concat(new Uint8Array(8), new Uint8Array([0x20, 0, 0x20])),
            },
          ],
        }),
      ),
    );
    expect(info.make).toBeNull();
    expect(info.userComment).toBe(false);
  });

  it(`caps strings at ${MAX_STRING_BYTES} bytes with a limit warning`, () => {
    const { info, codes } = read(
      buildTiff(spec({ ifd0: [{ tag: 0x010f, type: ASCII, value: "x".repeat(2000) }] })),
    );
    expect(info.make).toHaveLength(MAX_STRING_BYTES);
    expect(codes).toEqual(["limit"]);
  });
});

describe("readTiff: GPS", () => {
  it.each([
    [48.858222, 2.2945, 35],
    [-33.856783, 151.215297, 5],
    [-22.951944, -43.210556, -12],
  ])("reads %f, %f, altitude %f", (lat, lon, alt) => {
    const { info, warnings } = read(buildTiff(spec({ gps: gpsEntries(lat, lon, alt) })));
    expect(warnings).toEqual([]);
    expect(info.gps?.position?.latitude).toBeCloseTo(lat, 5);
    expect(info.gps?.position?.longitude).toBeCloseTo(lon, 5);
    expect(info.gps?.altitude).toBe(alt);
    expect(info.gps?.tags).toBe(7);
  });

  it("reports a GPS IFD without a position", () => {
    const { info, warnings } = read(
      buildTiff(spec({ gps: [{ tag: 0, type: BYTE, value: [2, 3, 0, 0] }] })),
    );
    expect(info.gps).toEqual({ tags: 1, position: null, altitude: null });
    expect(warnings).toEqual([]);
  });

  const withGps = (gps: TiffEntry[]) => read(buildTiff(spec({ gps })));
  const base = gpsEntries(10, 20);

  it("rejects a zero denominator, an out-of-range value, a bad ref or a missing longitude", () => {
    const replace = (tag: number, entry: Partial<TiffEntry>) =>
      base.map((e) => (e.tag === tag ? { ...e, ...entry } : e));
    for (const gps of [
      replace(2, { value: [10, 0, 0, 1, 0, 1] }),
      replace(2, { value: [91, 1, 0, 1, 0, 1] }),
      replace(1, { value: "X" }),
      base.filter((e) => e.tag !== 4),
      replace(2, { value: [1, 1, 1, 1, 1, 1, 1, 1] }),
    ]) {
      const { info, codes } = withGps(gps);
      expect(info.gps?.position).toBeNull();
      expect(codes).toContain("malformed");
    }
  });

  it("assumes N/E when a reference is missing, with a warning", () => {
    const { info, codes } = withGps(base.filter((e) => e.tag !== 1));
    expect(info.gps?.position?.latitude).toBeCloseTo(10, 5);
    expect(codes).toEqual(["nonstandard"]);
  });
});

describe("readTiff: thumbnail", () => {
  it("finds a JPEG thumbnail in IFD1", () => {
    const tiff = buildTiff(
      spec({ ifd0: [{ tag: 0x010f, type: ASCII, value: "A" }], thumbnail: new Uint8Array(300) }),
    );
    const { info, warnings } = read(tiff);
    expect(info.thumbnail).toEqual({ offset: tiff.length - 300, length: 300 });
    expect(warnings).toEqual([]);
  });

  it("finds a strip thumbnail and rejects one outside the block", () => {
    const strip = buildTiff(
      spec({
        ifd1: [
          { tag: 0x0111, type: LONG, value: [8] },
          { tag: 0x0117, type: LONG, value: [4] },
        ],
      }),
    );
    expect(read(strip).info.thumbnail).toEqual({ offset: 8, length: 4 });
    const outside = buildTiff(
      spec({
        ifd1: [
          { tag: 0x0201, type: LONG, value: [8] },
          { tag: 0x0202, type: LONG, value: [99_999] },
        ],
      }),
    );
    expect(read(outside).info.thumbnail).toBeNull();
    expect(read(outside).codes).toEqual(["malformed"]);
  });
});

describe("readTiff: hostile structure", () => {
  it("stops an Exif IFD pointer that loops back to IFD0", () => {
    const tiff = buildTiff(spec({ ifd0: [{ tag: 0x010f, type: ASCII, value: "A" }], exif: [] }));
    const view = new DataView(tiff.buffer);
    // IFD0 at 8: entries sorted, Make (0x010F) then ExifIFD (0x8769); its value is at 8+2+12+8.
    view.setUint32(8 + 2 + 12 + 8, 8, true);
    const { info, codes } = read(tiff);
    expect(info.make).toBe("A");
    expect(codes).toEqual(["malformed"]);
  });

  it("stops IFD0's next pointer looping to itself", () => {
    const tiff = buildTiff(spec({ ifd0: [{ tag: 0x0112, type: SHORT, value: [1] }] }));
    new DataView(tiff.buffer).setUint32(8 + 2 + 12, 8, true);
    expect(read(tiff).codes).toEqual(["malformed"]);
  });

  it("rejects a value that points past the TIFF block even when the file goes on", () => {
    const tiff = buildTiff(
      spec({ ifd0: [{ tag: 0x010f, type: ASCII, value: "Avelqor", count: 5000 }] }),
    );
    const host = concat(tiff, new TextEncoder().encode("x".repeat(6000)));
    const warnings: Warning[] = [];
    expect(readTiff(host, 0, tiff.length, warnings).make).toBeNull();
    expect(warnings.map((w) => w.code)).toEqual(["malformed"]);
  });

  it("rejects IFD offsets outside the block", () => {
    const tiff = buildTiff(spec({}));
    new DataView(tiff.buffer).setUint32(4, 0xfffffff0, true);
    expect(read(tiff).codes).toEqual(["malformed"]);
  });

  it(`reads at most ${MAX_IFD_ENTRIES} entries per IFD`, () => {
    const count = MAX_IFD_ENTRIES + 10;
    const tiff = new Uint8Array(8 + 2 + count * 12 + 4);
    const view = new DataView(tiff.buffer);
    tiff.set([0x49, 0x49, 42, 0, 8, 0, 0, 0]);
    view.setUint16(8, count, true);
    for (let i = 0; i < count; i++) view.setUint16(10 + i * 12, 0xc000 + i, true);
    // The last real entry, beyond the cap, is never read.
    view.setUint16(10 + (count - 1) * 12, 0x0112, true);
    view.setUint16(10 + (count - 1) * 12 + 2, SHORT, true);
    view.setUint32(10 + (count - 1) * 12 + 4, 1, true);
    view.setUint16(10 + (count - 1) * 12 + 8, 6, true);
    const { info, codes } = read(tiff);
    expect(info.orientation).toBeNull();
    expect(codes).toEqual(["limit"]);
  });

  it("reads the entries that fit when the count runs past the block", () => {
    const tiff = orientationTiff(6, "II");
    new DataView(tiff.buffer).setUint16(8, 400, true);
    const { info, codes } = read(tiff);
    expect(info.make).toBe("Avelqor");
    expect(codes).toContain("truncated");
  });

  it("notes IFDs after IFD1 without reading them", () => {
    const tiff = buildTiff(spec({ thumbnail: new Uint8Array(4) }));
    const view = new DataView(tiff.buffer);
    const ifd1 = view.getUint32(8 + 2, true); // IFD0 has no entries: its next pointer is at 10
    const entries = view.getUint16(ifd1, true);
    view.setUint32(ifd1 + 2 + entries * 12, 8, true);
    expect(read(tiff).codes).toEqual(["nonstandard"]);
  });

  it("ignores entries of unknown types", () => {
    const tiff = buildTiff(spec({ ifd0: [{ tag: 0x010f, type: 99, value: [1, 2, 3, 4] }] }));
    expect(read(tiff)).toMatchObject({ warnings: [], info: { make: null } });
  });

  it("uses RATIONAL GPS values only", () => {
    const gps = gpsEntries(1, 2).map((e) =>
      e.tag === 2 ? { ...e, type: SHORT, value: [1, 0, 0] } : e,
    );
    const { info } = read(buildTiff(spec({ gps })));
    expect(info.gps?.position).toBeNull();
  });
});

describe("readTiff: Orientation entry", () => {
  const entryOf = (ifd0: readonly TiffEntry[]) =>
    read(buildTiff(spec({ ifd0 }))).info.orientationEntry;

  it("reports the type and count of the Orientation entry", () => {
    expect(entryOf([{ tag: 0x0112, type: SHORT, value: [6] }])).toEqual({
      type: SHORT,
      count: 1,
      repeated: false,
    });
    expect(entryOf([{ tag: 0x0112, type: LONG, value: [6, 6] }])).toEqual({
      type: LONG,
      count: 2,
      repeated: false,
    });
    expect(entryOf([{ tag: 0x010f, type: ASCII, value: "X" }])).toBeNull();
  });

  it("flags a repeated Orientation tag, even when the first has an unknown type", () => {
    const twice = [
      { tag: 0x0112, type: SHORT, value: [3] },
      { tag: 0x0112, type: SHORT, value: [6] },
    ];
    expect(entryOf(twice)).toEqual({ type: SHORT, count: 1, repeated: true });
    const unknownFirst = [
      { tag: 0x0112, type: 99, value: new Uint8Array(2) },
      { tag: 0x0112, type: SHORT, value: [6] },
    ];
    expect(entryOf(unknownFirst)).toEqual({ type: SHORT, count: 1, repeated: true });
    const unknownOnly = [{ tag: 0x0112, type: 99, value: new Uint8Array(2) }];
    expect(entryOf(unknownOnly)).toBeNull();
  });
});
