// The rate helpers of the tax rates dataset, in a module of their own so a
// page can import them without schema.ts: the validator, its currency import and the
// Intl.DisplayNames it builds at load would otherwise ride along into the island chunk.
// Pure: no imports, no work at load. Re-used by schema.ts; public through index.ts.

/** 0 to 100 with up to four decimals, no sign, no exponent, no leading or trailing zeros. */
const RATE = /^(0|[1-9]\d?|100)(\.\d{0,3}[1-9])?$/;

export const isRate = (value: unknown): value is string =>
  typeof value === "string" && RATE.test(value) && (!value.startsWith("100") || value === "100");

/**
 * A rate as an exact fraction of the price: "25.5" → 255 / 1000, "9.975" → 9975 / 100000. The
 * denominator is a power of ten, so a calculator can work in integer minor units.
 */
export function rateFraction(rate: string): { numerator: number; denominator: number } {
  if (!isRate(rate)) throw new Error(`Not a rate: ${rate}`);
  const [whole = "", decimals = ""] = rate.split(".");
  return { numerator: Number(whole + decimals), denominator: 100 * 10 ** decimals.length };
}
