import type { ExampleInputs, ToolExample } from "../types";
import { normalizeOptions, OUTPUT } from "./logic";
import { downloadNames, type Row, zipName } from "./state";

// The worked example: three photos, two of them with the same name, converted
// with the frontmatter's options. The download names and the ZIP name come from the island's own
// downloadNames and zipName; nothing on the page is typed by hand. No pixels are
// decoded: the build has no canvas encoder, and the names don't depend on the image. Build time
// only: tool.ts is read by the routes and layouts, never by an island.

const FILE_KEYS = ["first", "second", "third"] as const;

type FileKey = (typeof FILE_KEYS)[number];

export interface ExampleResult {
  /** Download name of each photo, as the island names it. */
  readonly names: Readonly<Record<FileKey, string>>;
  /** Name of the "Download all" ZIP. */
  readonly zip: string;
  /** "JPG" or "PNG". */
  readonly format: string;
  /** JPG quality in percent, as the slider shows it. */
  readonly quality: number;
}

function text(inputs: ExampleInputs, key: string): string {
  const value = inputs[key];
  if (typeof value !== "string" || value.trim() === "") {
    throw new Error(`example input "${key}" must be a file name`);
  }
  return value;
}

export function computeExample(inputs: ExampleInputs): ExampleResult {
  const { format, quality } = inputs;
  if (format !== "jpeg" && format !== "png") {
    throw new Error('example input "format" must be "jpeg" or "png"');
  }
  if (typeof quality !== "number" || normalizeOptions({ quality }).quality !== quality) {
    throw new Error('example input "quality" must be a number from 0.5 to 1 in steps of 0.01');
  }
  const options = normalizeOptions({ format, quality });
  const files = FILE_KEYS.map((key) => text(inputs, key));
  // Converted rows as the island holds them; the result's pixels play no part in the names.
  const rows: Row[] = files.map((name, i) => ({
    id: i + 1,
    file: new File([], name),
    phase: {
      kind: "converted",
      options,
      result: { blob: new Blob([]), width: 1, height: 1, notes: [] },
    },
  }));
  const names = downloadNames(rows);
  const nameOf = (i: number): string => {
    const name = names.get(i + 1);
    if (name === undefined) throw new Error(`example: no download name for "${files[i]}"`);
    return name;
  };
  return {
    names: { first: nameOf(0), second: nameOf(1), third: nameOf(2) },
    zip: zipName(rows),
    format: OUTPUT[options.format].extension.toUpperCase(),
    quality: Math.round(options.quality * 100),
  };
}

export const example: ToolExample = { compute: computeExample };
