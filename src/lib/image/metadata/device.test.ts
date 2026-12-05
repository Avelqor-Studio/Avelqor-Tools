import { existsSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { readMetadata } from "./read";
import { isHeic, stripMetadata } from "./strip";
import { verifyClean } from "./verify";

// Real iPhone files (tests/fixtures/images/device/README.md). Each test skips while its
// file is absent (the 48 MP HEIC is not sourced yet). The HEIC tests check the
// assumption about the brands real iPhone files carry.
const DEVICE = new URL("../../../../tests/fixtures/images/device/", import.meta.url);
const path = (name: string) => new URL(name, DEVICE);
const has = (name: string) => existsSync(path(name));
const bytes = (name: string) => new Uint8Array(readFileSync(path(name)));

/** Major and compatible brands of the leading `ftyp` box. */
function brands(data: Uint8Array): { major: string; compatible: string[] } {
  const view = new DataView(data.buffer, data.byteOffset, data.byteLength);
  const size = view.getUint32(0);
  const brand = (at: number) => String.fromCharCode(...data.subarray(at, at + 4));
  const compatible: string[] = [];
  for (let at = 16; at + 4 <= size; at += 4) compatible.push(brand(at));
  return { major: brand(8), compatible };
}

describe("iPhone captures", () => {
  for (const name of ["iphone-heic-12mp-gps.heic", "iphone-heic-48mp.heic"]) {
    it.skipIf(!has(name))(`detects ${name} as HEIC and refuses to strip it`, () => {
      const data = bytes(name);
      console.info(name, brands(data));
      expect(isHeic(data)).toBe(true);
      expect(stripMetadata(data)).toMatchObject({ ok: false, code: "heic" });
    });
  }

  it.skipIf(!has("iphone-jpeg-gps.jpg"))("reads GPS from the iPhone JPEG and cleans it", () => {
    const data = bytes("iphone-jpeg-gps.jpg");
    expect(isHeic(data)).toBe(false);
    const before = readMetadata(data);
    expect(before.complete).toBe(true);
    expect(before.exif?.gps?.position).not.toBeNull();
    const stripped = stripMetadata(data);
    if (!stripped.ok) throw new Error(`strip failed: ${stripped.code} ${stripped.detail}`);
    expect(verifyClean(readMetadata(stripped.bytes))).toEqual({ ok: true });
  });
});
