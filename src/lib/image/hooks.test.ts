import { describe, expect, it, vi } from "vitest";
import { type CanvasKit, canvasEnv, type HookDecoder } from "./canvas";
import type { Pixels } from "./pixels";
import { hookDecoder } from "./serve";

// Decoder hooks: formats whose row says `decode: "hook"` come from a loader, loaded
// once, as pixels the pipeline reads without a canvas.
const pixels: Pixels = {
  width: 3,
  height: 2,
  data: Uint8ClampedArray.from([0, 1, 2, 3, 4, 5].flatMap((v) => [v, v, v, 255])),
};
const noKit: CanvasKit = { create: () => null, toBlob: async () => null };
const noResize = async () => pixels;

describe("hookDecoder", () => {
  it("loads a format's decoder once and refuses formats without one", async () => {
    const decode = vi.fn(async () => ({ ok: true as const, value: { pixels, pages: 4 } }));
    const load = vi.fn(async () => decode);
    const hook = hookDecoder({ tiff: load });
    const file = new Blob([]);
    expect(await hook(file, "tiff", 2)).toMatchObject({ ok: true, value: { pages: 4 } });
    await hook(file, "tiff", 3);
    expect(load).toHaveBeenCalledTimes(1);
    expect(decode).toHaveBeenLastCalledWith(file, 3);
    expect(await hook(file, "svg", 0)).toMatchObject({ ok: false, code: "unsupported-format" });
  });
});

describe("canvasEnv with a decoder hook", () => {
  const hook: HookDecoder = async (_file, _format, page) =>
    page < 2
      ? { ok: true, value: { pixels, pages: 2 } }
      : { ok: false, code: "damaged", detail: `no page ${page}` };

  it("reads the whole image or a crop from the hook's pixels", async () => {
    const env = canvasEnv(noKit, noResize, hook);
    const opened = await env.decode(new Blob([]), "tiff", 1);
    if (!opened.ok) throw new Error(opened.code);
    expect(opened.value).toMatchObject({ width: 3, height: 2, pages: 2 });
    const whole = await opened.value.read({ x: 0, y: 0, width: 3, height: 2 });
    expect(whole).toEqual({ ok: true, value: pixels });
    const crop = await opened.value.read({ x: 1, y: 0, width: 2, height: 2 });
    if (!crop.ok) throw new Error(crop.code);
    expect([...crop.value.data].filter((_, i) => i % 4 === 0)).toEqual([1, 2, 4, 5]);
  });

  it("passes the hook's failures on, and refuses hook formats without a hook", async () => {
    expect(await canvasEnv(noKit, noResize, hook).decode(new Blob([]), "tiff", 2)).toMatchObject({
      code: "damaged",
    });
    expect(await canvasEnv(noKit, noResize).decode(new Blob([]), "tiff", 0)).toMatchObject({
      code: "unsupported-format",
      detail: "tiff",
    });
  });
});
