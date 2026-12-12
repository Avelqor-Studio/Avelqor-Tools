// EAN-13, UPC-A and EAN-8: digits in 7-module symbols between guard bars. The left half uses the
// L set (and, in EAN-13, the G set in a pattern chosen by the first digit, which has no bars of
// its own); the right half uses the R set. UPC-A is EAN-13 with a leading 0, so all its left
// symbols are L.
import { checkDigit } from "./check-digit";
import type { Barcode, BarcodeLabel, EncodeResult } from "./types";

/** L-set patterns of the digits 0–9, 1 for a bar module. */
export const L_CODES = [
  "0001101",
  "0011001",
  "0010011",
  "0111101",
  "0100011",
  "0110001",
  "0101111",
  "0111011",
  "0110111",
  "0001011",
] as const;

/** The R set is the L set with bars and spaces swapped. */
export const R_CODES = L_CODES.map((code) =>
  [...code].map((m) => (m === "1" ? "0" : "1")).join(""),
);

/** The G set is the R set read backwards. */
export const G_CODES = R_CODES.map((code) => [...code].reverse().join(""));

/** EAN-13: the L/G pattern of the six left digits for each first digit. */
export const PARITY = [
  "LLLLLL",
  "LLGLGG",
  "LLGGLG",
  "LLGGGL",
  "LGLLGG",
  "LGGLLG",
  "LGGGLL",
  "LGLGLG",
  "LGLGGL",
  "LGGLGL",
] as const;

const START = "101";
const MIDDLE = "01010";
const END = "101";

type EanType = "ean13" | "upca" | "ean8";

/** Digits without the check digit, and the quiet zones in modules on each side. */
const SHAPE: Readonly<Record<EanType, { digits: number; left: number; right: number }>> = {
  ean13: { digits: 12, left: 11, right: 7 },
  upca: { digits: 11, left: 9, right: 9 },
  ean8: { digits: 7, left: 7, right: 7 },
};

/** Spaces and hyphens people type in a number; they are not part of it. */
const SEPARATORS = /[\s-]/g;

/** The number with its check digit, or why it cannot be one. */
function complete(
  type: EanType,
  input: string,
): { ok: true; digits: string; typed: boolean } | { ok: false; result: EncodeResult } {
  const digits = input.replace(SEPARATORS, "");
  const fail = (issue: Extract<EncodeResult, { ok: false }>["issue"]) => ({
    ok: false as const,
    result: { ok: false as const, issue },
  });
  if (digits === "") return fail({ code: "empty" });
  if (!/^\d+$/.test(digits)) return fail({ code: "digit" });
  const { digits: length } = SHAPE[type];
  if (digits.length === length) {
    return { ok: true, digits: digits + checkDigit(digits), typed: false };
  }
  if (digits.length === length + 1) {
    const expected = checkDigit(digits.slice(0, length));
    const typed = Number(digits[length]);
    if (typed !== expected) return fail({ code: "check", expected, typed });
    return { ok: true, digits, typed: true };
  }
  return fail({ code: "length", digits: length });
}

/** The 7-module symbols of `digits` in the given sets ("L", "G" or "R" per digit). */
function symbols(digits: string, sets: string): string {
  let out = "";
  for (let i = 0; i < digits.length; i++) {
    const digit = Number(digits[i]);
    const set = sets[i];
    out += set === "L" ? L_CODES[digit] : set === "G" ? G_CODES[digit] : R_CODES[digit];
  }
  return out;
}

export function encodeEan(type: EanType, input: string): EncodeResult {
  const number = complete(type, input);
  if (!number.ok) return number.result;
  const { digits, typed } = number;
  const { left: quietLeft, right: quietRight } = SHAPE[type];

  // EAN-13 and UPC-A share one layout: 13 digits, the first one only setting the parity.
  const full = type === "upca" ? `0${digits}` : digits;
  const half = type === "ean8" ? 4 : 6;
  const leftDigits = type === "ean8" ? full.slice(0, 4) : full.slice(1, 7);
  const rightDigits = type === "ean8" ? full.slice(4) : full.slice(7);
  const leftSets = type === "ean8" ? "LLLL" : (PARITY[Number(full[0])] ?? "LLLLLL");
  const pattern =
    START + symbols(leftDigits, leftSets) + MIDDLE + symbols(rightDigits, "R".repeat(half)) + END;

  const modules = new Uint8Array(quietLeft + pattern.length + quietRight);
  for (let i = 0; i < pattern.length; i++) modules[quietLeft + i] = pattern[i] === "1" ? 1 : 0;

  const startAt = quietLeft;
  const leftAt = startAt + START.length;
  const middleAt = leftAt + half * 7;
  const rightAt = middleAt + MIDDLE.length;
  const endAt = rightAt + half * 7;
  const long: [number, number][] = [
    [startAt, leftAt],
    [middleAt, rightAt],
    [endAt, endAt + END.length],
  ];
  const under = (text: string, from: number): BarcodeLabel[] =>
    [...text].map((digit, i) => ({ text: digit, center: from + i * 7 + 3.5 }));

  let labels: BarcodeLabel[];
  if (type === "ean13") {
    labels = [
      { text: full[0] ?? "", center: startAt - 4 },
      ...under(leftDigits, leftAt),
      ...under(rightDigits, rightAt),
    ];
  } else if (type === "upca") {
    // The first and the last digit print outside the guards; their symbols' bars are long.
    long.push([leftAt, leftAt + 7], [endAt - 7, endAt]);
    labels = [
      { text: digits[0] ?? "", center: startAt - 4 },
      ...under(leftDigits.slice(1), leftAt + 7),
      ...under(rightDigits.slice(0, 5), rightAt),
      { text: digits[11] ?? "", center: endAt + END.length + 4 },
    ];
  } else {
    labels = [...under(leftDigits, leftAt), ...under(rightDigits, rightAt)];
  }

  const barcode: Barcode = {
    type,
    modules,
    data: digits,
    long,
    labels,
    check: { digit: Number(digits[digits.length - 1]), typed },
  };
  return { ok: true, barcode };
}
