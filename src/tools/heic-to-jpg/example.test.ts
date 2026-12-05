import { describe, expect, it } from "vitest";
import { exampleResolver } from "../../lib/content/worked-example";
import type { ExampleInputs } from "../types";
import { computeExample } from "./example";
import tool from "./tool";

const INPUTS: ExampleInputs = {
  first: "IMG_0001.HEIC",
  second: "IMG_0001.HEIC",
  third: "IMG_0002.HEIC",
  format: "jpeg",
  quality: 0.92,
};

describe("worked example", () => {
  it("names the downloads and the ZIP as the island does", () => {
    expect(computeExample(INPUTS)).toEqual({
      names: { first: "IMG_0001.jpg", second: "IMG_0001 (2).jpg", third: "IMG_0002.jpg" },
      zip: "heic-to-jpg.zip",
      format: "JPG",
      quality: 92,
    });
  });

  it("follows the format", () => {
    const result = computeExample({ ...INPUTS, format: "png", quality: 1 });
    expect(result.names.second).toBe("IMG_0001 (2).png");
    expect(result.zip).toBe("heic-to-png.zip");
    expect(result.format).toBe("PNG");
  });

  it("is deterministic", () => {
    expect(computeExample(INPUTS)).toEqual(computeExample(INPUTS));
  });

  it("names the input that is missing or invalid", () => {
    const { first: _first, ...noFirst } = INPUTS;
    expect(() => computeExample(noFirst)).toThrow('"first"');
    expect(() => computeExample({ ...INPUTS, third: " " })).toThrow('"third"');
    expect(() => computeExample({ ...INPUTS, format: "webp" })).toThrow('"format"');
    expect(() => computeExample({ ...INPUTS, quality: 0.4 })).toThrow('"quality"');
    expect(() => computeExample({ ...INPUTS, quality: 0.925 })).toThrow('"quality"');
  });

  it("fills the page's placeholders", () => {
    const resolve = exampleResolver(tool, INPUTS, "en");
    const path = (name: string) => {
      const [root, ...keys] = name.split(".");
      return { name, root: root as "result", keys };
    };
    expect(resolve(path("result.names.second"))).toBe("IMG_0001 (2).jpg");
    expect(resolve(path("result.quality"))).toBe("92");
  });
});
