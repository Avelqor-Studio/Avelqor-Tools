// Code 128 with code sets B (printable ASCII, one character per symbol) and C (two digits per
// symbol). Set A (control characters) is not offered, so every input is printable ASCII and the
// encoder only chooses where to switch between B and C. Each symbol is 3 bars and 3 spaces, 11
// modules in all; the stop symbol has a fourth bar and is 13 modules.
import type { Barcode, EncodeResult } from "./types";

/**
 * Bar and space widths (in modules, bar first) of the symbol values 0–106: 103 to 105 are the
 * start symbols of sets A, B and C, 106 is the stop symbol.
 */
// biome-ignore format: ten symbol values per row
export const PATTERNS = [
  "212222", "222122", "222221", "121223", "121322", "131222", "122213", "122312", "132212", "221213",
  "221312", "231212", "112232", "122132", "122231", "113222", "123122", "123221", "223211", "221132",
  "221231", "213212", "223112", "312131", "311222", "321122", "321221", "312212", "322112", "322211",
  "212123", "212321", "232121", "111323", "131123", "131321", "112313", "132113", "132311", "211313",
  "231113", "231311", "112133", "112331", "132131", "113123", "113321", "133121", "313121", "211331",
  "231131", "213113", "213311", "213131", "311123", "311321", "331121", "312113", "312311", "332111",
  "314111", "221411", "431111", "111224", "111422", "121124", "121421", "141122", "141221", "112214",
  "112412", "122114", "122411", "142112", "142211", "241211", "221114", "413111", "241112", "134111",
  "111242", "121142", "121241", "114212", "124112", "124211", "411212", "421112", "421211", "212141",
  "214121", "412121", "111143", "111341", "131141", "114113", "114311", "411113", "411311", "113141",
  "114131", "311141", "411131", "211412", "211214", "211232", "2331112",
] as const;

const START_B = 104;
const START_C = 105;
const STOP = 106;
/** In set B, switch to set C; in set C, switch to set B. */
const CODE_C = 99;
const CODE_B = 100;

/** The longest text the page encodes: past this a label gets too wide to print or scan well. */
export const MAX_TEXT = 80;
/** Modules of white on each side. */
export const QUIET_ZONE = 10;

const isPrintable = (code: number) => code >= 32 && code <= 126;
const isDigit = (text: string, i: number) => {
  const code = text.charCodeAt(i);
  return code >= 48 && code <= 57;
};

/**
 * The symbol values of `text` (printable ASCII), start symbol first, without the check symbol and
 * the stop. The fewest symbols over every way to split the text between sets B and C, by dynamic
 * programming from the end; on a tie it stays in the current set, and starts in B.
 */
export function symbolValues(text: string): number[] {
  const n = text.length;
  // cost[i][s]: the fewest symbols that encode text[i..] when the current set is s (0 = B, 1 = C).
  const costB = new Array<number>(n + 1).fill(0);
  const costC = new Array<number>(n + 1).fill(0);
  const pairAt = (i: number) => i + 1 < n && isDigit(text, i) && isDigit(text, i + 1);
  for (let i = n - 1; i >= 0; i--) {
    const inB = 1 + (costB[i + 1] ?? 0);
    const inC = pairAt(i) ? 1 + (costC[i + 2] ?? 0) : Number.POSITIVE_INFINITY;
    costB[i] = Math.min(inB, 1 + inC);
    costC[i] = Math.min(inC, 1 + inB);
  }

  let set: "B" | "C" = (costC[0] ?? 0) < (costB[0] ?? 0) ? "C" : "B";
  const values = [set === "B" ? START_B : START_C];
  let i = 0;
  while (i < n) {
    const inB = 1 + (costB[i + 1] ?? 0);
    const inC = pairAt(i) ? 1 + (costC[i + 2] ?? 0) : Number.POSITIVE_INFINITY;
    const stay = set === "B" ? inB : inC;
    const other = set === "B" ? inC : inB;
    if (other + 1 < stay) {
      values.push(set === "B" ? CODE_C : CODE_B);
      set = set === "B" ? "C" : "B";
    }
    if (set === "C") {
      values.push(Number(text.slice(i, i + 2)));
      i += 2;
    } else {
      values.push(text.charCodeAt(i) - 32);
      i += 1;
    }
  }
  return values;
}

/** The check symbol: the start value plus each later value times its position, modulo 103. */
export function checkValue(values: readonly number[]): number {
  let sum = values[0] ?? 0;
  for (let i = 1; i < values.length; i++) sum += (values[i] ?? 0) * i;
  return sum % 103;
}

export function encodeCode128(text: string): EncodeResult {
  if (text === "") return { ok: false, issue: { code: "empty" } };
  const outside = [
    ...new Set([...text].filter((character) => !isPrintable(character.codePointAt(0) ?? 0))),
  ];
  if (outside.length > 0) {
    return { ok: false, issue: { code: "character", characters: outside.join("") } };
  }
  if (text.length > MAX_TEXT) return { ok: false, issue: { code: "long", max: MAX_TEXT } };

  const values = symbolValues(text);
  values.push(checkValue(values), STOP);
  const widths = values.map((value) => PATTERNS[value] ?? "").join("");
  let length = 0;
  for (const width of widths) length += Number(width);

  const modules = new Uint8Array(QUIET_ZONE + length + QUIET_ZONE);
  let at = QUIET_ZONE;
  for (let i = 0; i < widths.length; i++) {
    const width = Number(widths[i]);
    if (i % 2 === 0) modules.fill(1, at, at + width);
    at += width;
  }

  const barcode: Barcode = {
    type: "code128",
    modules,
    data: text,
    long: [],
    labels: [{ text, center: modules.length / 2 }],
    check: null,
  };
  return { ok: true, barcode };
}
