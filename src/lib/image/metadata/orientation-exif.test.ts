import { describe, expect, it } from "vitest";
import type { Warning } from "./common";
import {
  needsOrientationSegment,
  ORIENTATION_SEGMENT_BYTES,
  orientationSegment,
} from "./orientation-exif";
import { readTiff } from "./tiff";

const hex = (bytes: Uint8Array) =>
  Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("");

describe("orientationSegment", () => {
  it("writes a 36-byte big-endian APP1 with IFD0 Orientation only", () => {
    const segment = orientationSegment(6);
    expect(segment?.length).toBe(ORIENTATION_SEGMENT_BYTES);
    expect(hex(segment ?? new Uint8Array())).toBe(
      "ffe10022457869660000" +
        "4d4d002a00000008" +
        "0001" +
        "011200030000000100060000" +
        "00000000",
    );
  });

  it.each([2, 3, 4, 5, 6, 7, 8])("reads back as Orientation %i, a single SHORT", (value) => {
    const segment = orientationSegment(value);
    if (!segment) throw new Error("expected a segment");
    const warnings: Warning[] = [];
    const info = readTiff(segment, 10, segment.length - 10, warnings);
    expect(warnings).toEqual([]);
    expect(info).toMatchObject({
      byteOrder: "MM",
      orientation: value,
      orientationEntry: { type: 3, count: 1, repeated: false },
      make: null,
      gps: null,
      thumbnail: null,
    });
  });

  it.each([null, 1, 0, 9, 65535, -1, 2.5, Number.NaN])("writes nothing for %s", (value) => {
    expect(needsOrientationSegment(value)).toBe(false);
    expect(orientationSegment(value)).toBeNull();
  });
});
