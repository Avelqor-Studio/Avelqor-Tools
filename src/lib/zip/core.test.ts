/// <reference types="node" />
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { readZip } from "../../../tests/e2e/helpers/zip-reader";
import { buildZip, compressionFor } from "./core";
import { checkLimits, ZIP_MAX_BYTES, ZIP_MAX_ENTRIES } from "./limits";

const SYNTHETIC = new URL("../../../tests/fixtures/images/synthetic/", import.meta.url);
const fixture = (name: string) => readFileSync(new URL(name, SYNTHETIC));
const blob = (bytes: Uint8Array | string) => new Blob([bytes as BlobPart]);
const UTF8 = 0x800;

async function zipBuffer(...args: Parameters<typeof buildZip>): Promise<Buffer> {
  const outcome = await buildZip(...args);
  if (!outcome.ok) throw new Error(`${outcome.code}: ${outcome.detail}`);
  expect(outcome.value.type).toBe("application/zip");
  return Buffer.from(await outcome.value.arrayBuffer());
}

describe("compressionFor", () => {
  it("stores already-compressed formats and deflates the rest", () => {
    for (const name of ["a.jpg", "b.JPEG", "c.png", "d.webp", "e.heic", "f.avif", "g.zip"])
      expect(compressionFor(name), name).toBe("store");
    for (const name of ["a.svg", "b.csv", "c.txt", "noext", ".jpg"])
      expect(compressionFor(name), name).toBe("deflate");
  });
});

describe("buildZip", () => {
  const jpeg = fixture("jpeg-c2pa.jpg");
  const png = fixture("png-exif-xmp-icc.png");
  const webp = fixture("webp-exif-xmp-icc.webp");
  const svg = `<svg xmlns="http://www.w3.org/2000/svg">${"<rect/>".repeat(200)}</svg>`;

  it("round-trips every file byte for byte through an independent reader", async () => {
    const zip = await zipBuffer([
      { name: "a.jpg", data: blob(jpeg) },
      { name: "b.png", data: blob(png) },
      { name: "c.webp", data: blob(webp) },
      { name: "d.svg", data: blob(svg) },
    ]);
    const entries = readZip(zip);
    expect(entries.map(({ name }) => name)).toEqual(["a.jpg", "b.png", "c.webp", "d.svg"]);
    expect(entries[0]?.data.equals(jpeg)).toBe(true);
    expect(entries[1]?.data.equals(png)).toBe(true);
    expect(entries[2]?.data.equals(webp)).toBe(true);
    expect(entries[3]?.data.toString("utf8")).toBe(svg);
    expect(entries.map(({ method }) => method)).toEqual([0, 0, 0, 8]);
  });

  it("flags non-ASCII names as UTF-8 (bit 11) in the local and central headers", async () => {
    const names = ["İstanbul-ğüşçı.jpg", "صورة.png", "café.webp", "plain.jpg"];
    const zip = await zipBuffer(names.map((name) => ({ name, data: blob("x") })));
    const entries = readZip(zip);
    expect(entries.map(({ name }) => name)).toEqual(names);
    expect(entries.map(({ flags }) => Boolean(flags & UTF8))).toEqual([true, true, true, false]);
    expect(entries.map(({ localFlags }) => Boolean(localFlags & UTF8))).toEqual([
      true,
      true,
      true,
      false,
    ]);
  });

  it("makes names safe and unique inside the ZIP, whatever the caller passed", async () => {
    const zip = await zipBuffer([
      { name: "../evil.jpg", data: blob("1") },
      { name: "A.jpg", data: blob("2") },
      { name: "a.JPG", data: blob("3") },
    ]);
    expect(readZip(zip).map(({ name }) => name)).toEqual(["_evil.jpg", "A.jpg", "a (2).JPG"]);
  });

  it("dates every entry with the ZIP's time, not the file's lastModified", async () => {
    const date = new Date(2026, 10, 1, 14, 30, 24);
    const file = new File(["x"], "old.jpg", { lastModified: Date.UTC(2001, 0, 1) });
    const [entry] = readZip(await zipBuffer([{ name: file.name, data: file }], { date }));
    expect(entry?.modified).toEqual({
      year: 2026,
      month: 11,
      day: 1,
      hour: 14,
      minute: 30,
      second: 24,
    });
  });

  it("reports progress per file and stops between files when cancelled", async () => {
    const controller = new AbortController();
    const calls: [number, number][] = [];
    const outcome = await buildZip(
      [1, 2, 3].map((n) => ({ name: `${n}.png`, data: blob(String(n)) })),
      {
        signal: controller.signal,
        progress: (done, total) => {
          calls.push([done, total]);
          if (done === 1) controller.abort();
        },
      },
    );
    expect(calls).toEqual([[1, 3]]);
    expect(outcome).toMatchObject({ ok: false, code: "cancelled" });
  });

  it("fails with read-failed when a file can no longer be read", async () => {
    const gone = { size: 3, arrayBuffer: () => Promise.reject(new Error("NotReadableError")) };
    const outcome = await buildZip([{ name: "gone.jpg", data: gone as unknown as Blob }]);
    expect(outcome).toEqual({
      ok: false,
      code: "read-failed",
      detail: "gone.jpg: Error: NotReadableError",
    });
  });

  it("refuses an empty ZIP", async () => {
    expect(await buildZip([])).toMatchObject({ ok: false, code: "zip-empty" });
  });
});

describe("checkLimits", () => {
  it("allows up to ZIP_MAX_BYTES (512 MiB) of input and ZIP_MAX_ENTRIES files", () => {
    expect(ZIP_MAX_BYTES).toBe(512 * 1024 * 1024);
    expect(checkLimits([ZIP_MAX_BYTES - 1, 1])).toBeNull();
    expect(checkLimits([ZIP_MAX_BYTES, 1])).toMatchObject({ code: "zip-too-large" });
    expect(checkLimits(new Array<number>(ZIP_MAX_ENTRIES).fill(1))).toBeNull();
    expect(checkLimits(new Array<number>(ZIP_MAX_ENTRIES + 1).fill(1))).toMatchObject({
      code: "zip-too-many-files",
    });
    expect(checkLimits([])).toMatchObject({ code: "zip-empty" });
  });
});
