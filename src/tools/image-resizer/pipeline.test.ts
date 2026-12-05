// The resizer's pipeline with the real pica in Node (JS and WASM) and a fake canvas: output sizes
// are exact for every mode, and WebP output is refused where detection fails.
import { describe, expect, it } from "vitest";
import type { CanvasFormat } from "../../lib/image/formats";
import { picaResize } from "../../lib/image/pica";
import { type OutputOptions, processImage } from "../../lib/image/pipeline";
import type { Pixels } from "../../lib/image/pixels";
import { fakeEnv, jpegHead, pngHead } from "../../lib/image/test-env";
import type { ResizeSettings } from "./logic";
import { normalizeOutput, RESIZER_ACCEPT, resizerPlan } from "./pipeline";

const signal = new AbortController().signal;

async function resize(
  source: { width: number; height: number },
  settings: ResizeSettings,
  options: { output?: OutputOptions; encodes?: CanvasFormat[]; alpha?: number } = {},
) {
  const env = fakeEnv({
    decoded: source,
    resize: (pixels, to) => picaResize(pixels, to),
    ...(options.encodes ? { encodes: options.encodes } : {}),
    ...(options.alpha === undefined ? {} : { alpha: options.alpha }),
  });
  const job = {
    file: new Blob([pngHead(source.width, source.height)]),
    accept: RESIZER_ACCEPT,
    params: settings,
    output: options.output ?? { format: "same" as const, quality: 0.92 },
  };
  return { outcome: await processImage(job, env, resizerPlan, signal), env };
}

function pixelsOf(env: ReturnType<typeof fakeEnv>): Pixels {
  const pixels = env.encoded[0]?.pixels;
  if (!pixels) throw new Error("nothing was encoded");
  return pixels;
}

describe("resizer pipeline with pica", () => {
  it("gives exact output sizes in every mode", async () => {
    const cases: [ResizeSettings, number, number][] = [
      [{ mode: "pixels", lock: true, side: "width", size: 50 }, 50, 34],
      [{ mode: "pixels", lock: false, width: 17, height: 91 }, 17, 91],
      [{ mode: "percent", percent: 33 }, 33, 22],
      [{ mode: "fit", width: 40, height: 40 }, 40, 27],
      [{ mode: "fill", width: 30, height: 30 }, 30, 30],
      [{ mode: "percent", percent: 250 }, 250, 168],
    ];
    for (const [settings, width, height] of cases) {
      const { outcome, env } = await resize({ width: 100, height: 67 }, settings);
      expect(outcome, settings.mode).toMatchObject({ ok: true, value: { width, height } });
      const pixels = pixelsOf(env);
      expect([pixels.width, pixels.height, pixels.data.length]).toEqual([
        width,
        height,
        width * height * 4,
      ]);
    }
  });

  it("reads the centered crop for fill", async () => {
    const { env } = await resize(
      { width: 100, height: 67 },
      { mode: "fill", width: 30, height: 30 },
    );
    expect(env.reads).toEqual([{ x: 16, y: 0, width: 67, height: 67 }]);
  });

  it("handles extreme ratios down to 1 px", async () => {
    const { outcome } = await resize(
      { width: 2000, height: 3 },
      { mode: "pixels", lock: true, side: "width", size: 100 },
    );
    expect(outcome).toMatchObject({ ok: true, value: { width: 100, height: 1 } });
  });

  it("keeps opaque images opaque, so a JPG gets no transparency note", async () => {
    const { outcome } = await resize(
      { width: 64, height: 64 },
      { mode: "percent", percent: 37 },
      { output: { format: "jpeg", quality: 0.9 } },
    );
    expect(outcome).toMatchObject({ ok: true, value: { notes: [] } });
  });

  it("refuses WebP output where detection fails", async () => {
    const { outcome, env } = await resize(
      { width: 10, height: 10 },
      { mode: "percent", percent: 50 },
      { output: { format: "webp", quality: 0.9 }, encodes: ["jpeg", "png"] },
    );
    expect(outcome).toMatchObject({ ok: false, code: "encode-unavailable" });
    expect(env.encoded).toEqual([]);
  });

  it("returns the plan's failure for an output that would be too large", async () => {
    const env = fakeEnv({ decoded: { width: 8000, height: 6000 } });
    const job = {
      file: new Blob([jpegHead(8000, 6000)]),
      accept: RESIZER_ACCEPT,
      params: { mode: "percent", percent: 1000 } as const,
      output: { format: "same" as const, quality: 0.92 },
    };
    expect(await processImage(job, env, resizerPlan, signal)).toMatchObject({
      ok: false,
      code: "output-too-large",
    });
  });
});

describe("normalizeOutput", () => {
  it("defaults to same as input and clamps quality", () => {
    expect(normalizeOutput({})).toEqual({ format: "same", quality: 0.92 });
    expect(normalizeOutput({ format: "webp", quality: 0.333 })).toEqual({
      format: "webp",
      quality: 0.5,
    });
    expect(normalizeOutput({ format: "gif", quality: 2 })).toEqual({ format: "same", quality: 1 });
  });
});
