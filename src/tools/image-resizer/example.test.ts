import { describe, expect, it } from "vitest";
import { computeExample, type ExampleResult } from "./example";

// The worked example of the content file: the island's planResize and downloadNames.
describe("image resizer worked example", () => {
  const inputs = {
    file: "IMG_0042.jpg",
    width: 4032,
    height: 3024,
    boxWidth: 1920,
    boxHeight: 1080,
    square: 1080,
  };

  it("fits the photo in the box, crops the centered square and names the download", () => {
    expect(computeExample(inputs)).toEqual<ExampleResult>({
      fit: { width: 1440, height: 1080 },
      fill: { x: 504, crop: 3024 },
      name: "IMG_0042-1440x1080.jpg",
    });
  });

  it("names the input that is missing or wrong", () => {
    expect(() => computeExample({ ...inputs, square: 0 })).toThrow('"square"');
    expect(() => computeExample({ ...inputs, file: "" })).toThrow('"file"');
    expect(() => computeExample({ ...inputs, width: 1000, height: 1000 })).toThrow("non-square");
  });
});
