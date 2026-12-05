import { afterEach, describe, expect, it, vi } from "vitest";

// decodesAvif: the probe decodes through createImageBitmap, once per page.
describe("decodesAvif", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.resetModules();
  });

  it("is false where createImageBitmap is missing or rejects the probe", async () => {
    const { decodesAvif } = await import("./avif-probe");
    expect(await decodesAvif()).toBe(false);
    vi.resetModules();
    vi.stubGlobal("createImageBitmap", () =>
      Promise.reject(new DOMException("no", "InvalidStateError")),
    );
    expect(await (await import("./avif-probe")).decodesAvif()).toBe(false);
  });

  it("is true when the 1 × 1 probe decodes as AVIF, and runs once", async () => {
    const decode = vi.fn(async (blob: Blob) => {
      const bytes = new Uint8Array(await blob.arrayBuffer());
      expect(blob.type).toBe("image/avif");
      expect(new TextDecoder().decode(bytes.subarray(4, 12))).toBe("ftypavif");
      return { width: 1, height: 1, close: vi.fn() };
    });
    vi.stubGlobal("createImageBitmap", decode);
    const { decodesAvif } = await import("./avif-probe");
    expect(await decodesAvif()).toBe(true);
    expect(await decodesAvif()).toBe(true);
    expect(decode).toHaveBeenCalledTimes(1);
  });
});
