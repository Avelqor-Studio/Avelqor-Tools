import { describe, expect, it } from "vitest";
import { encodeIco, icoSizesOf, packIco, padToSquare, readIco } from "./ico";
import { processImage } from "./pipeline";
import type { Pixels } from "./pixels";
import { fakeEnv, pngHead } from "./test-env";

// The ICO encoder hook: a transparent square, sizes from the original,
// PNG entries in one directory.
const filled = (width: number, height: number, value = 200): Pixels => ({
  width,
  height,
  data: new Uint8ClampedArray(width * height * 4).fill(value),
});

describe("packIco and readIco", () => {
  it("writes a directory of PNG entries, smallest first, 256 as 0", () => {
    const png = (n: number) => Uint8Array.from({ length: n }, (_, i) => i % 251);
    const ico = packIco([
      { size: 256, png: png(40) },
      { size: 16, png: png(10) },
      { size: 32, png: png(20) },
    ]);
    expect([...ico.subarray(0, 6)]).toEqual([0, 0, 1, 0, 3, 0]);
    const view = new DataView(ico.buffer);
    // Entry 3 (256): width and height bytes 0, 1 plane, 32 bits, 40 bytes at 6 + 48 + 10 + 20.
    expect([ico[38], ico[39]]).toEqual([0, 0]);
    expect([view.getUint16(42, true), view.getUint16(44, true)]).toEqual([1, 32]);
    expect([view.getUint32(46, true), view.getUint32(50, true)]).toEqual([40, 84]);
    expect(ico.length).toBe(6 + 48 + 70);
    const entries = readIco(ico);
    expect(entries?.map((entry) => [entry.size, entry.png.length])).toEqual([
      [16, 10],
      [32, 20],
      [256, 40],
    ]);
    expect([...(entries?.[2]?.png ?? [])]).toEqual([...png(40)]);
  });

  it("refuses a file that isn't an icon directory", () => {
    expect(readIco(Uint8Array.from([0, 0, 2, 0, 1, 0]))).toBeNull();
    expect(readIco(Uint8Array.from([0, 0, 1, 0, 1, 0]))).toBeNull();
  });
});

describe("padToSquare", () => {
  it("centers a wide image on a transparent square", () => {
    const square = padToSquare(filled(4, 2));
    expect([square.width, square.height]).toEqual([4, 4]);
    const alpha = (x: number, y: number) => square.data[(y * 4 + x) * 4 + 3];
    expect([alpha(0, 0), alpha(0, 1), alpha(0, 2), alpha(0, 3)]).toEqual([0, 200, 200, 0]);
    const tall = padToSquare(filled(1, 3));
    expect([tall.width, tall.data[3], tall.data[7]]).toEqual([3, 0, 200]);
    const same = filled(5, 5);
    expect(padToSquare(same)).toBe(same);
  });
});

describe("encodeIco", () => {
  it("keeps valid sizes only, the defaults when none", () => {
    expect(icoSizesOf({ icoSizes: [48, 16, 17, 16] })).toEqual([16, 48]);
    expect(icoSizesOf({})).toEqual([16, 32, 48]);
  });

  it("resizes the original once to the largest size, the rest from that, all as PNG", async () => {
    const env = fakeEnv({ decoded: null });
    const signal = new AbortController().signal;
    const out = await encodeIco(filled(300, 200), { icoSizes: [16, 256, 48] }, env, signal);
    if (!out.ok) throw new Error(out.code);
    expect(env.resizes).toEqual([
      { width: 256, height: 256 },
      { width: 48, height: 48 },
      { width: 16, height: 16 },
    ]);
    expect(env.encoded.map((e) => [e.format, e.pixels.width])).toEqual([
      ["png", 256],
      ["png", 48],
      ["png", 16],
    ]);
    expect(out.value.entries).toEqual([16, 48, 256]);
    expect(out.value.size).toEqual({ width: 256, height: 256 });
    expect(out.value.notes).toEqual(["padded"]);
    const entries = readIco(new Uint8Array(await out.value.blob.arrayBuffer()));
    expect(entries?.map((entry) => entry.size)).toEqual([16, 48, 256]);
    expect(out.value.blob.type).toBe("image/x-icon");
  });

  it("notes an enlargement when the largest size is bigger than the image", async () => {
    const env = fakeEnv({ decoded: null });
    const out = await encodeIco(
      filled(32, 32),
      { icoSizes: [32, 64] },
      env,
      new AbortController().signal,
    );
    expect(out.ok && out.value.notes).toEqual(["upscaled"]);
    expect(env.resizes).toEqual([
      { width: 64, height: 64 },
      { width: 32, height: 32 },
    ]);
  });

  it("runs through the pipeline as ICO output, and is refused without the hook", async () => {
    const job = {
      file: new Blob([pngHead(40, 20)]),
      accept: ["png"] as const,
      params: { icoSizes: [16, 32] },
      output: { format: "ico" as const, quality: 1 },
    };
    const keep = (source: { width: number; height: number }) => ({
      ok: true as const,
      value: { ...source, crop: null, upscaled: false },
    });
    const signal = new AbortController().signal;
    const env = fakeEnv({ decoded: { width: 40, height: 20 } });
    const done = await processImage(job, env, keep, signal, { ico: encodeIco });
    if (!done.ok) throw new Error(done.code);
    expect(done.value).toMatchObject({ format: "ico", width: 32, height: 32, entries: [16, 32] });
    expect(done.value.notes).toEqual(["padded"]);
    expect(await processImage(job, env, keep, signal)).toMatchObject({
      ok: false,
      code: "encode-unavailable",
    });
  });
});
