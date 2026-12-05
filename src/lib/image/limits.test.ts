import { describe, expect, it } from "vitest";
import { MAX_DECODE_PIXELS, pixelCount, WORKER_RESTART_PIXELS, withinDecodeLimit } from "./limits";

describe("image pixel limits", () => {
  it("are 50 MP to decode and 16 MP before a Worker restart", () => {
    expect(MAX_DECODE_PIXELS).toBe(50_000_000);
    expect(WORKER_RESTART_PIXELS).toBe(16_000_000);
  });

  it("allow the iPhone sizes: 12 MP, 24 MP and 48 MP HEIF Max", () => {
    // 4032 × 3024, 5712 × 4284 and 8064 × 6048: iPhone 12 MP, 24 MP and 48 MP captures.
    expect(withinDecodeLimit(4032, 3024)).toBe(true);
    expect(withinDecodeLimit(5712, 4284)).toBe(true);
    expect(withinDecodeLimit(8064, 6048)).toBe(true);
  });

  it("refuse anything above 50,000,000 pixels", () => {
    expect(withinDecodeLimit(10_000, 5000)).toBe(true); // exactly 50,000,000
    expect(withinDecodeLimit(10_000, 5001)).toBe(false);
    expect(withinDecodeLimit(16_320, 12_240)).toBe(false); // 200 MP
  });

  it("treat a missing or invalid side as over the limit", () => {
    expect(pixelCount(0, 100)).toBe(Number.POSITIVE_INFINITY);
    expect(pixelCount(100, -1)).toBe(Number.POSITIVE_INFINITY);
    expect(pixelCount(1.5, 2)).toBe(Number.POSITIVE_INFINITY);
    expect(pixelCount(Number.NaN, 2)).toBe(Number.POSITIVE_INFINITY);
    expect(withinDecodeLimit(0, 0)).toBe(false);
    expect(pixelCount(4032, 3024)).toBe(12_192_768);
  });
});
