/// <reference types="node" />
// Test helper: the real libheif-js WASM module in Node, and the heic.fyi fixtures (CC0, decision
// 021). Unit tests only; the Worker loads the same files with import() and fetch.
import { existsSync, readFileSync } from "node:fs";
import { createRequire } from "node:module";
import libheif from "libheif-js/libheif-wasm/libheif.js";
import type { Libheif } from "./decode";

const require = createRequire(import.meta.url);

let module: Libheif | null = null;

/** One libheif instance for a test file (instantiating takes ~20 ms). */
export function loadLibheif(): Libheif {
  module ??= libheif({
    wasmBinary: readFileSync(require.resolve("libheif-js/libheif-wasm/libheif.wasm")),
  }) as unknown as Libheif;
  return module;
}

const DIR = "tests/fixtures/images/heic-fyi/";

export const fixture = (name: string): Uint8Array<ArrayBuffer> =>
  new Uint8Array(readFileSync(`${DIR}${name}`));

export const hasFixture = (name: string): boolean => existsSync(`${DIR}${name}`);

/** A 16 × 16 grid of mean RGB values, for comparing two decodes of the same chart. */
export function grid(rgba: Uint8ClampedArray, width: number, height: number): number[] {
  const out: number[] = [];
  for (let gy = 0; gy < 16; gy++)
    for (let gx = 0; gx < 16; gx++) {
      const sum = [0, 0, 0];
      let n = 0;
      const x0 = Math.floor((gx * width) / 16);
      const x1 = Math.floor(((gx + 1) * width) / 16);
      const y0 = Math.floor((gy * height) / 16);
      const y1 = Math.floor(((gy + 1) * height) / 16);
      for (let y = y0; y < y1; y += 2)
        for (let x = x0; x < x1; x += 2) {
          const i = (y * width + x) * 4;
          for (let c = 0; c < 3; c++) sum[c] = (sum[c] ?? 0) + (rgba[i + c] ?? 0);
          n++;
        }
      out.push(...sum.map((s) => s / n));
    }
  return out;
}

/** Mean absolute difference of two grids. */
export const gridDiff = (a: readonly number[], b: readonly number[]): number =>
  a.reduce((sum, value, i) => sum + Math.abs(value - (b[i] ?? 0)), 0) / a.length;
