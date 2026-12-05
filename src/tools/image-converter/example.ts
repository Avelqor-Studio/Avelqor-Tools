// The converter pages' worked example: one file converted with the page's
// preset. The output name comes from the island's own naming (`outputs`); the file sizes are inputs
// measured by converting the committed fixture in Chromium, and the page's e2e spec converts it
// again and checks the output size against them, so the copy never states a number no browser
// produced. Build time only: tool.ts is read by the routes and layouts, never by an island.
import { formatBytes } from "../../components/core/dropzone";
import { listLocale } from "../../i18n";
import type { ExampleInputs, ToolExample } from "../types";
import { PRESETS, type PresetId } from "./presets";
import { DEFAULT_SVG, outputs } from "./state";

interface ExampleResult {
  /** The download name (of the first page, for a multi-page file). */
  readonly name: string;
  /** Every download name, as a list ("scan-page-1.jpg, scan-page-2.jpg and scan-page-3.jpg"). */
  readonly names: string;
  readonly pages: number;
  /** The output's size in px: the input's, times `scale` for an SVG, or the largest ICO size. */
  readonly width: number;
  readonly height: number;
  /** ICO only: its sizes, as a list ("16, 32 and 48"). */
  readonly sizes: string;
  readonly before: string;
  readonly after: string;
  /** The output's size as a whole percentage of the input's. */
  readonly percent: number;
  /** How many times larger or smaller the output is, one decimal. */
  readonly times: number;
}

function whole(inputs: ExampleInputs, key: string): number {
  const value = inputs[key];
  if (typeof value !== "number" || !Number.isInteger(value) || value < 1) {
    throw new Error(`example input "${key}" must be a whole number`);
  }
  return value;
}

const list = (items: readonly string[]) =>
  new Intl.ListFormat(listLocale("en"), { type: "conjunction" }).format(items);

function icoSizes(value: ExampleInputs[string]): number[] {
  const sizes = Array.isArray(value) ? value : [];
  if (sizes.length === 0 || !sizes.every((size) => typeof size === "number" && size >= 1)) {
    throw new Error('example input "sizes" must be a list of icon sizes in px');
  }
  return sizes as number[];
}

function computeFor(preset: PresetId, inputs: ExampleInputs): ExampleResult {
  const file = inputs.file;
  if (typeof file !== "string" || file.trim() === "") {
    throw new Error('example input "file" must be a file name');
  }
  const width = whole(inputs, "width");
  const height = whole(inputs, "height");
  const before = whole(inputs, "before");
  const after = whole(inputs, "after");
  // A multi-page TIFF gives one file per page; the sizes are then the whole file and all pages.
  const pages = inputs.pages === undefined ? 1 : whole(inputs, "pages");
  // An SVG is drawn at a scale of its own size; an ICO holds several square sizes.
  const scale = inputs.scale === undefined ? 1 : whole(inputs, "scale");
  const sizes = inputs.sizes === undefined ? [] : icoSizes(inputs.sizes);
  const [format = "png"] = PRESETS[preset].outputs;
  const out =
    sizes.length > 0
      ? { width: Math.max(...sizes), height: Math.max(...sizes) }
      : { width: width * scale, height: height * scale };
  const result = {
    blob: new Blob([]),
    ...out,
    source: { width, height },
    input: "png" as const,
    format,
    notes: [],
  };
  const named = outputs([
    {
      id: 1,
      file: new File([], file),
      phase: {
        kind: "converted",
        key: { output: { format, quality: 0.92 }, svg: DEFAULT_SVG, icoSizes: [] },
        results: Array.from({ length: pages }, () => result),
      },
    },
  ]);
  const [first] = named;
  if (!first) throw new Error("example: no output name");
  const ratio = after / before;
  return {
    name: first.name,
    names: list(named.map((o) => o.name)),
    pages,
    ...out,
    sizes: list(sizes.map(String)),
    before: formatBytes(before, "en"),
    after: formatBytes(after, "en"),
    percent: Math.round(ratio * 100),
    times: Math.round((ratio >= 1 ? ratio : 1 / ratio) * 10) / 10,
  };
}

const plain: Intl.NumberFormatOptions = { useGrouping: false };

/** The worked example of the page for `preset`. */
export function converterExample(preset: PresetId): ToolExample {
  return {
    compute: (inputs) => computeFor(preset, inputs),
    formats: {
      "example.width": plain,
      "example.height": plain,
      "example.pages": plain,
      "result.width": plain,
      "result.height": plain,
    },
  };
}
