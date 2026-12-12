// A decoder for the tests: reads a row of modules back to its data the way a scanner does, by
// symbol widths and the published tables, and checks the guards, the parity, the check digit or
// check symbol and the quiet zones. Written apart from the encoders' layout code, so a wrong
// position, parity choice, set switch or check value fails to decode or decodes to other data.
import { checkDigit } from "./check-digit";
import { PATTERNS } from "./code128";
import { G_CODES, L_CODES, PARITY, R_CODES } from "./ean";

/** Runs of equal modules from the first bar to the last: [width, width, …], bar first. */
function runs(modules: Uint8Array): { widths: number[]; before: number; after: number } {
  const first = modules.indexOf(1);
  const last = modules.lastIndexOf(1);
  if (first < 0) throw new Error("no bars");
  const widths: number[] = [];
  let width = 1;
  for (let i = first + 1; i <= last; i++) {
    if (modules[i] === modules[i - 1]) width += 1;
    else {
      widths.push(width);
      width = 1;
    }
  }
  widths.push(width);
  return { widths, before: first, after: modules.length - 1 - last };
}

/** Code 128: the text, after checking the start, the check symbol, the stop and the quiet zones. */
export function readCode128(modules: Uint8Array): string {
  const { widths, before, after } = runs(modules);
  if (before < 10 || after < 10) throw new Error("quiet zone under 10 modules");
  const stop = widths.slice(-7).join("");
  if (stop !== PATTERNS[106]) throw new Error(`no stop pattern: ${stop}`);
  const body = widths.slice(0, -7);
  if (body.length % 6 !== 0) throw new Error("symbols are not 6 elements");
  const values: number[] = [];
  for (let i = 0; i < body.length; i += 6) {
    const value = PATTERNS.indexOf(body.slice(i, i + 6).join("") as (typeof PATTERNS)[number]);
    if (value < 0 || value > 105) throw new Error(`unknown symbol at ${i / 6}`);
    values.push(value);
  }
  const check = values.pop();
  let sum = values[0] ?? 0;
  for (let i = 1; i < values.length; i++) sum += (values[i] ?? 0) * i;
  if (sum % 103 !== check) throw new Error("check symbol does not match");

  let set = values[0] === 104 ? "B" : values[0] === 105 ? "C" : "?";
  if (set === "?") throw new Error("not a set B or C start");
  let text = "";
  for (const value of values.slice(1)) {
    if (set === "B" && value === 99) set = "C";
    else if (set === "C" && value === 100) set = "B";
    else if (set === "B" && value < 95) text += String.fromCharCode(value + 32);
    else if (set === "C" && value < 100) text += String(value).padStart(2, "0");
    else throw new Error(`value ${value} not valid in set ${set}`);
  }
  return text;
}

/** One 7-module digit: its value and set, or an error. */
function digitOf(modules: string): { digit: number; set: "L" | "G" | "R" } {
  for (const [set, codes] of [
    ["L", L_CODES],
    ["G", G_CODES],
    ["R", R_CODES],
  ] as const) {
    const digit = (codes as readonly string[]).indexOf(modules);
    if (digit >= 0) return { digit, set };
  }
  throw new Error(`not a digit: ${modules}`);
}

/**
 * EAN-13, UPC-A or EAN-8 by its length: the digits with the check digit (UPC-A without the
 * leading 0 that EAN-13 would read), after checking the guards, the parity and the check digit.
 */
export function readEan(modules: Uint8Array, type: "ean13" | "upca" | "ean8"): string {
  const first = modules.indexOf(1);
  const last = modules.lastIndexOf(1);
  const row = [...modules.subarray(first, last + 1)].join("");
  const half = type === "ean8" ? 4 : 6;
  if (row.length !== 3 + 14 * half + 5 + 3) throw new Error(`length ${row.length}`);
  const minQuiet = { ean13: [11, 7], upca: [9, 9], ean8: [7, 7] }[type];
  if (first < (minQuiet[0] ?? 0) || modules.length - 1 - last < (minQuiet[1] ?? 0)) {
    throw new Error("quiet zone too small");
  }
  const middleAt = 3 + 7 * half;
  if (row.slice(0, 3) !== "101" || row.slice(-3) !== "101") throw new Error("end guards");
  if (row.slice(middleAt, middleAt + 5) !== "01010") throw new Error("middle guard");

  const left = Array.from({ length: half }, (_, i) => digitOf(row.slice(3 + 7 * i, 10 + 7 * i)));
  const right = Array.from({ length: half }, (_, i) =>
    digitOf(row.slice(middleAt + 5 + 7 * i, middleAt + 12 + 7 * i)),
  );
  if (right.some((d) => d.set !== "R")) throw new Error("right half not in the R set");
  if (left.some((d) => d.set === "R")) throw new Error("left half in the R set");

  let digits = [...left, ...right].map((d) => d.digit).join("");
  if (type === "ean8") {
    if (left.some((d) => d.set !== "L")) throw new Error("EAN-8 left half not all L");
  } else {
    const parity = left.map((d) => d.set).join("");
    const leading = (PARITY as readonly string[]).indexOf(parity);
    if (leading < 0) throw new Error(`unknown parity ${parity}`);
    if (type === "upca" && leading !== 0) throw new Error("UPC-A must read as EAN-13 with 0");
    if (type === "ean13") digits = `${leading}${digits}`;
  }
  if (checkDigit(digits.slice(0, -1)) !== Number(digits.slice(-1))) {
    throw new Error("check digit does not match");
  }
  return digits;
}
