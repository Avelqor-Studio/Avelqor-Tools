import { describe, expect, it } from "vitest";
import { failure, type Outcome } from "../worker/protocol";
import type { FormatId } from "./formats";
import { MAX_DECODE_PIXELS } from "./limits";
import { checkInput, type OutputOptions, type Plan, type PlanFn, processImage } from "./pipeline";
import { fakeEnv, jpegHead, pngHead, webpHead } from "./test-env";

const ALL: FormatId[] = ["jpeg", "png", "webp"];
const file = (head: Uint8Array<ArrayBuffer>) => new Blob([head]);
const signal = () => new AbortController().signal;

/** A plan of half the size, or of a fixed size and crop. */
const half: PlanFn<null, never> = (source) => ({
  ok: true,
  value: { width: source.width / 2, height: source.height / 2, crop: null, upscaled: false },
});
const fixed =
  (plan: Plan): PlanFn<null, never> =>
  () => ({ ok: true, value: plan });

const same: OutputOptions = { format: "same", quality: 0.9 };

function run(
  head: Uint8Array<ArrayBuffer>,
  env: ReturnType<typeof fakeEnv>,
  { output = same, plan = half, accept = ALL } = {} as {
    output?: OutputOptions;
    plan?: PlanFn<null, "bad">;
    accept?: FormatId[];
  },
) {
  return processImage({ file: file(head), accept, params: null, output }, env, plan, signal());
}

const value = <T>(outcome: Outcome<T, string>): T => {
  if (!outcome.ok) throw new Error(`${outcome.code}: ${outcome.detail}`);
  return outcome.value;
};

describe("checkInput", () => {
  it("recognizes each format by its first bytes, never by name", async () => {
    expect(await checkInput(file(jpegHead(10, 10)), ALL)).toEqual({ ok: true, value: "jpeg" });
    expect(await checkInput(file(pngHead(10, 10)), ALL)).toEqual({ ok: true, value: "png" });
    expect(await checkInput(file(webpHead(10, 10)), ALL)).toEqual({ ok: true, value: "webp" });
  });

  it("refuses HEIC, unknown bytes and formats the tool doesn't take", async () => {
    const heic = new Uint8Array([0, 0, 0, 20, ...new TextEncoder().encode("ftypheic"), 0, 0, 0, 0]);
    const heicPadded = new Uint8Array(24);
    heicPadded.set(heic);
    heicPadded.set(new TextEncoder().encode("mif1"), 16);
    expect(await checkInput(file(heicPadded), ALL)).toMatchObject({ code: "heic-unsupported" });
    const gif = new TextEncoder().encode("GIF89a\x01\x00\x01\x00");
    expect(await checkInput(file(gif), ALL)).toMatchObject({
      code: "unsupported-format",
      detail: "gif",
    });
    const text = new TextEncoder().encode("not an image");
    expect(await checkInput(file(text), ALL)).toMatchObject({
      code: "unsupported-format",
      detail: "other",
    });
    expect(await checkInput(file(webpHead(1, 1)), ["jpeg", "png"])).toMatchObject({
      code: "unsupported-format",
      detail: "webp",
    });
  });

  it("refuses a header size above the decode limit before decoding", async () => {
    expect(await checkInput(file(pngHead(10_000, 5001)), ALL)).toMatchObject({
      code: "too-many-pixels",
    });
    expect(await checkInput(file(pngHead(10_000, 5000)), ALL)).toEqual({ ok: true, value: "png" });
    expect(10_000 * 5000).toBe(MAX_DECODE_PIXELS);
  });

  it("reports a file that can't be read", async () => {
    const broken = { slice: () => ({ arrayBuffer: () => Promise.reject(new Error("gone")) }) };
    expect(await checkInput(broken as unknown as Blob, ALL)).toMatchObject({ code: "read-failed" });
  });
});

describe("processImage", () => {
  it("decodes, reads the whole source, resizes and encodes in the input's format", async () => {
    const env = fakeEnv({ decoded: { width: 40, height: 20 } });
    const result = value(await run(pngHead(40, 20), env));
    expect(result).toMatchObject({
      width: 20,
      height: 10,
      source: { width: 40, height: 20 },
      input: "png",
      format: "png",
      notes: [],
    });
    expect(result.blob.type).toBe("image/png");
    expect(env.reads).toEqual([{ x: 0, y: 0, width: 40, height: 20 }]);
    expect(env.resizes).toEqual([{ width: 20, height: 10 }]);
  });

  it("plans on the decoded (upright) size, not the header's", async () => {
    // A rotated JPEG: stored 40 × 20, shown 20 × 40.
    const env = fakeEnv({ decoded: { width: 20, height: 40 } });
    expect(value(await run(jpegHead(40, 20), env))).toMatchObject({ width: 10, height: 20 });
  });

  it("reads only the crop and skips the resize when the size already matches", async () => {
    const crop = { x: 5, y: 0, width: 10, height: 10 };
    const env = fakeEnv({ decoded: { width: 20, height: 10 } });
    const plan = fixed({ width: 10, height: 10, crop, upscaled: false });
    expect(value(await run(jpegHead(20, 10), env, { plan }))).toMatchObject({
      width: 10,
      height: 10,
    });
    expect(env.reads).toEqual([crop]);
    expect(env.resizes).toEqual([]);
  });

  it("notes upscaling", async () => {
    const env = fakeEnv({ decoded: { width: 2, height: 2 } });
    const plan = fixed({ width: 4, height: 4, crop: null, upscaled: true });
    expect(value(await run(pngHead(2, 2), env, { plan })).notes).toEqual(["upscaled"]);
  });

  it("fills transparency white for JPG and says so", async () => {
    const env = fakeEnv({ decoded: { width: 4, height: 4 }, alpha: 0 });
    const output: OutputOptions = { format: "jpeg", quality: 0.8 };
    const result = value(await run(pngHead(4, 4), env, { output }));
    expect(result).toMatchObject({ format: "jpeg", notes: ["flattened"] });
    const [encoded] = env.encoded;
    expect(encoded?.quality).toBe(0.8);
    expect([...(encoded?.pixels.data.subarray(0, 4) ?? [])]).toEqual([255, 255, 255, 255]);
  });

  it("keeps transparency for PNG and adds no note for an opaque JPG", async () => {
    const transparent = fakeEnv({ decoded: { width: 4, height: 4 }, alpha: 10 });
    expect(value(await run(pngHead(4, 4), transparent)).notes).toEqual([]);
    expect(transparent.encoded[0]?.pixels.data[3]).toBe(10);
    const opaque = fakeEnv({ decoded: { width: 4, height: 4 } });
    const output: OutputOptions = { format: "jpeg", quality: 0.9 };
    expect(value(await run(pngHead(4, 4), opaque, { output })).notes).toEqual([]);
  });

  it("fails WebP output where the canvas can't write it", async () => {
    const env = fakeEnv({ decoded: { width: 4, height: 4 }, encodes: ["jpeg", "png"] });
    const output: OutputOptions = { format: "webp", quality: 0.9 };
    expect(await run(pngHead(4, 4), env, { output })).toMatchObject({
      ok: false,
      code: "encode-unavailable",
    });
    expect(env.reads).toEqual([]);
  });

  it("writes PNG or JPG for a WebP kept 'same as input' where WebP can't be written", async () => {
    const opaque = fakeEnv({ decoded: { width: 4, height: 4 }, encodes: ["jpeg", "png"] });
    expect(value(await run(webpHead(4, 4), opaque))).toMatchObject({
      input: "webp",
      format: "jpeg",
      notes: ["format-changed"],
    });
    const clear = fakeEnv({ decoded: { width: 4, height: 4 }, alpha: 0, encodes: ["jpeg", "png"] });
    expect(value(await run(webpHead(4, 4), clear))).toMatchObject({
      format: "png",
      notes: ["format-changed"],
    });
  });

  it("returns the plan's failure, a decode failure and the encoder's failure", async () => {
    const bad: PlanFn<null, "bad"> = () => failure("bad", "no");
    expect(
      await run(pngHead(4, 4), fakeEnv({ decoded: { width: 4, height: 4 } }), { plan: bad }),
    ).toMatchObject({
      code: "bad",
    });
    expect(await run(pngHead(4, 4), fakeEnv({ decoded: null }))).toMatchObject({ code: "damaged" });
    const tooLarge = fakeEnv({
      decoded: { width: 4, height: 4 },
      encodeFailure: "too-large-for-browser",
    });
    expect(await run(pngHead(4, 4), tooLarge)).toMatchObject({ code: "too-large-for-browser" });
  });

  it("guards the decoded size too, for headers it can't read", async () => {
    const env = fakeEnv({ decoded: { width: 10_000, height: 5001 } });
    expect(await run(new Uint8Array([0xff, 0xd8, 0xff, 0xe0]), env)).toMatchObject({
      code: "too-many-pixels",
    });
  });

  it("stops when cancelled", async () => {
    const controller = new AbortController();
    controller.abort();
    const env = fakeEnv({ decoded: { width: 4, height: 4 } });
    const job = { file: file(pngHead(4, 4)), accept: ALL, params: null, output: same };
    expect(await processImage(job, env, half, controller.signal)).toMatchObject({
      code: "cancelled",
    });
    expect(env.reads).toEqual([]);
  });
});
