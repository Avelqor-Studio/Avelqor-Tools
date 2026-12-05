import type { ExampleInputs, ToolExample } from "../types";
import { planResize, type ResizePlan, type ResizeSettings } from "./logic";
import { downloadNames } from "./state";

// The worked example: one photo of the frontmatter's size, resized to fit a box and
// cropped to a square by the island's own planResize, with its download name from downloadNames.
// No pixels are decoded: the build has no canvas, and the sizes don't depend on the image. Build
// time only: tool.ts is read by the routes and layouts, never by an island.

export interface ExampleResult {
  readonly fit: { readonly width: number; readonly height: number };
  readonly fill: { readonly x: number; readonly crop: number };
  /** Download name of the fitted copy as JPG. */
  readonly name: string;
}

function side(inputs: ExampleInputs, key: string): number {
  const value = inputs[key];
  if (typeof value !== "number" || !Number.isInteger(value) || value < 1) {
    throw new Error(`example input "${key}" must be a whole number of pixels`);
  }
  return value;
}

function plan(source: { width: number; height: number }, settings: ResizeSettings): ResizePlan {
  const result = planResize(source, settings);
  if (!result.ok) throw new Error(`example: ${settings.mode} gave ${result.code}`);
  return result.value;
}

export function computeExample(inputs: ExampleInputs): ExampleResult {
  const source = { width: side(inputs, "width"), height: side(inputs, "height") };
  const box = { width: side(inputs, "boxWidth"), height: side(inputs, "boxHeight") };
  const square = side(inputs, "square");
  const file = inputs.file;
  if (typeof file !== "string" || file.trim() === "") {
    throw new Error('example input "file" must be a file name');
  }
  const fit = plan(source, { mode: "fit", ...box });
  const fill = plan(source, { mode: "fill", width: square, height: square });
  if (!fill.crop || fill.crop.width !== fill.crop.height) {
    throw new Error("example: the square crop needs a non-square photo");
  }
  const names = downloadNames([
    {
      id: 1,
      file: new File([], file),
      phase: {
        kind: "resized",
        key: { settings: { mode: "fit", ...box }, output: { format: "jpeg", quality: 0.92 } },
        result: {
          blob: new Blob([]),
          width: fit.width,
          height: fit.height,
          source,
          input: "jpeg",
          format: "jpeg",
          notes: [],
        },
      },
    },
  ]);
  const name = names.get(1);
  if (name === undefined) throw new Error("example: no download name");
  return {
    fit: { width: fit.width, height: fit.height },
    fill: { x: fill.crop.x, crop: fill.crop.width },
    name,
  };
}

const plain: Intl.NumberFormatOptions = { useGrouping: false };

export const example: ToolExample = {
  compute: computeExample,
  formats: {
    "example.width": plain,
    "example.height": plain,
    "example.boxWidth": plain,
    "example.boxHeight": plain,
    "example.square": plain,
    "result.fit.width": plain,
    "result.fit.height": plain,
    "result.fill.x": plain,
    "result.fill.crop": plain,
  },
};
