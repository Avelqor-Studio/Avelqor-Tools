import type { BarcodeType } from "../../lib/barcode";
import { encodeBarcode } from "../../lib/barcode";
import type { ExampleInputs, ToolExample } from "../types";

// The worked example: the build runs each sample through the same encoders as the island and
// reports the full numbers, the check digits and the sizes, so no digit on the page is typed by
// hand. Build time only.

const KEYS: Readonly<Record<string, BarcodeType>> = {
  label: "code128",
  ean: "ean13",
  upc: "upca",
  short: "ean8",
};

function encodeExample(type: BarcodeType, value: unknown, key: string) {
  if (typeof value !== "string") throw new Error(`example input "${key}" must be a string`);
  const result = encodeBarcode(type, value);
  if (!result.ok) throw new Error(`example input "${key}" is not valid: ${result.issue.code}`);
  return result.barcode;
}

/** Digits times 3 and 1 in turn from the right, added: the step before the check digit. */
function weightedSum(digits: string): number {
  let sum = 0;
  for (let i = 0; i < digits.length; i++) {
    sum += Number(digits[digits.length - 1 - i]) * (i % 2 === 0 ? 3 : 1);
  }
  return sum;
}

export const example: ToolExample = {
  compute: (inputs: ExampleInputs) => {
    const width = inputs["width"];
    if (typeof width !== "number" || !Number.isInteger(width) || width < 1) {
      throw new Error(`example input "width" must be a whole number of pixels`);
    }
    const out: Record<string, unknown> = {};
    for (const [key, type] of Object.entries(KEYS)) {
      const barcode = encodeExample(type, inputs[key], key);
      out[key] = {
        data: barcode.data,
        check: barcode.check?.digit ?? null,
        // The weighted sum of the digits before the check digit, as GS1's method adds them up.
        sum: barcode.check ? weightedSum(barcode.data.slice(0, -1)) : null,
        modules: barcode.modules.length,
        pixels: barcode.modules.length * width,
      };
    }
    return out;
  },
};
