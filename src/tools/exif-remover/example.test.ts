import { describe, expect, it } from "vitest";
import { exampleResolver } from "../../lib/content/worked-example";
import type { ExampleInputs } from "../types";
import { computeExample } from "./example";
import tool from "./tool";

const INPUTS: ExampleInputs = {
  make: "Apple",
  model: "iPhone 15",
  dateTaken: "2026:11:01 09:30:00",
  latitude: -33.856783,
  longitude: 151.215297,
};

describe("worked example", () => {
  it("reads the capture back, removes it losslessly and leaves nothing behind", () => {
    const result = computeExample(INPUTS);
    expect(result.found).toEqual({
      location: "33.8568° S, 151.2153° E",
      camera: "Apple iPhone 15",
      date: "2026:11:01 09:30:00",
    });
    expect(result.imageBytesChanged).toBe(0);
    expect(result.leftAfterCleaning).toBe(0);
    expect(result.removedBytes).toBeGreaterThan(0);
    expect(result.bytesBefore - result.bytesAfter).toBe(result.removedBytes);
  });

  it("puts north and east in the right hemisphere", () => {
    const result = computeExample({ ...INPUTS, latitude: 48.858222, longitude: 2.2945 });
    expect(result.found.location).toBe("48.8582° N, 2.2945° E");
  });

  it("is deterministic", () => {
    expect(computeExample(INPUTS)).toEqual(computeExample(INPUTS));
  });

  it("names the input that is missing or invalid", () => {
    const { make: _make, ...noMake } = INPUTS;
    expect(() => computeExample(noMake)).toThrow('"make"');
    expect(() => computeExample({ ...INPUTS, latitude: 91 })).toThrow('"latitude"');
    expect(() => computeExample({ ...INPUTS, longitude: "east" })).toThrow('"longitude"');
    expect(() => computeExample({ ...INPUTS, model: "Fotoğraf" })).toThrow("ASCII");
  });

  it("formats byte counts as the page shows them", () => {
    const resolve = exampleResolver(tool, INPUTS, "en");
    const removed = computeExample(INPUTS).removedBytes;
    expect(resolve({ name: "result.removedBytes", root: "result", keys: ["removedBytes"] })).toBe(
      `${removed} bytes`,
    );
  });
});
