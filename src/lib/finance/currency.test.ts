import { describe, expect, it } from "vitest";
import {
  CURRENCY_CODES,
  CURRENCY_DIGITS,
  ceilMinor,
  currencyChoices,
  currencyName,
  formatMoney,
  fromMinor,
  isCurrencyCode,
  minorDigits,
  toFixedMinor,
  toMinor,
} from "./currency";

describe("CURRENCY_CODES", () => {
  it("lists unique, sorted ISO 4217 codes that Intl accepts", () => {
    expect(new Set(CURRENCY_CODES).size).toBe(CURRENCY_CODES.length);
    expect([...CURRENCY_CODES]).toEqual([...CURRENCY_CODES].sort());
    for (const code of CURRENCY_CODES) {
      expect(code).toMatch(/^[A-Z]{3}$/);
      expect([0, 2, 3]).toContain(CURRENCY_DIGITS[code]);
    }
  });

  it("gives every code a minor unit, and the table has no extra codes", () => {
    expect(Object.keys(CURRENCY_DIGITS)).toEqual([...CURRENCY_CODES]);
    for (const code of CURRENCY_CODES) expect(Number.isInteger(minorDigits(code))).toBe(true);
  });

  it("follows List One of 2026-09-17: XCG and VED in, withdrawn ANG out", () => {
    expect(minorDigits("XCG")).toBe(2);
    expect(minorDigits("VED")).toBe(2);
    expect(isCurrencyCode("ANG")).toBe(false);
    expect(() => minorDigits("ANG")).toThrow(RangeError);
  });

  it("covers the main currency of every region and no precious metals", () => {
    for (const code of ["USD", "EUR", "JPY", "KWD", "BHD", "INR", "BRL", "ZAR", "EGP", "AED"]) {
      expect(isCurrencyCode(code)).toBe(true);
    }
    for (const code of ["XAU", "XTS", "usd", "", "US"]) expect(isCurrencyCode(code)).toBe(false);
  });
});

describe("minor units", () => {
  it("reads the fixed ISO 4217 table, not Intl", () => {
    // HUF, IDR and IQD are the ones ICU 78 (V8) gets wrong against ISO 4217.
    const expected = { USD: 2, JPY: 0, KWD: 3, HUF: 2, IDR: 2, IQD: 3, CLP: 0, COP: 2, ALL: 2 };
    for (const [code, digits] of Object.entries(expected)) expect(minorDigits(code)).toBe(digits);
  });

  it("rejects a code outside the table", () => {
    expect(() => minorDigits("XAU")).toThrow(RangeError);
  });

  it("converts to whole minor units and back", () => {
    expect(toMinor(1.005, "USD")).toBe(101);
    expect(toMinor(10_000, "USD")).toBe(1_000_000);
    expect(toMinor(1_000_000, "JPY")).toBe(1_000_000);
    expect(toMinor(5000.5, "KWD")).toBe(5_000_500);
    expect(fromMinor(86_066, "USD")).toBe(860.66);
    expect(fromMinor(845_528, "KWD")).toBe(845.528);
    expect(fromMinor(333, "JPY")).toBe(333);
  });
});

describe("toFixedMinor", () => {
  it("rounds like Intl currency formatting (halfExpand on the exact value)", () => {
    const usd = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" });
    for (const value of [0, 0.125, 1.005, 2.675, 16_288.946_267_774_42, 1234.565]) {
      expect(toFixedMinor(value, 2)).toBe(usd.format(value).replace(/[$,]/g, ""));
    }
    expect(toFixedMinor(0.125, 2)).toBe("0.13");
    expect(toFixedMinor(2.5, 0)).toBe("3");
  });

  it("writes large values without grouping or exponent", () => {
    expect(toFixedMinor(2 ** 130, 2)).toBe("1361129467683754000000000000000000000000.00");
    expect(toFixedMinor(1_234_567.891, 3)).toBe("1234567.891");
  });
});

describe("formatMoney", () => {
  it("formats in the currency's own minor unit", () => {
    expect(formatMoney(860.66, "USD", "en-US")).toBe("$860.66");
    expect(formatMoney(85_000, "JPY", "en-US")).toBe("¥85,000");
    expect(formatMoney(845.528, "KWD", "en-US")).toMatch(/845\.528/);
  });

  it("keeps Western digits in Arabic", () => {
    expect(formatMoney(1234.5, "USD", "ar")).not.toMatch(/[٠-٩]/);
    expect(formatMoney(1234.5, "USD", "ar")).toMatch(/1.234.50/);
  });
});

describe("currencyChoices", () => {
  it("names every currency in the locale, sorted by name", () => {
    const choices = currencyChoices("en");
    expect(choices).toHaveLength(CURRENCY_CODES.length);
    expect(choices.find((choice) => choice.code === "JPY")?.name).toBe("Japanese Yen");
    const names = choices.map((choice) => choice.name);
    expect(names).toEqual([...names].sort(new Intl.Collator("en").compare));
  });

  it("names one currency as the list does", () => {
    for (const code of ["USD", "JPY", "XCG"] as const) {
      expect(currencyName(code, "en")).toBe(
        currencyChoices("en").find((choice) => choice.code === code)?.name,
      );
    }
  });

  it("builds each locale's list once and hands out the same frozen list", () => {
    const first = currencyChoices("de");
    expect(currencyChoices("de")).toBe(first);
    expect(Object.isFrozen(first)).toBe(true);
    expect(currencyChoices("en")).not.toBe(first);
  });
});

describe("ceilMinor", () => {
  it("rounds up to the minor unit and keeps exact amounts, float noise included", () => {
    expect(ceilMinor(129.0816, "USD")).toBe(129.09);
    expect(ceilMinor(100, "USD")).toBe(100);
    expect(ceilMinor(0.1 + 0.2, "USD")).toBe(0.3);
    expect(ceilMinor(333.3333, "JPY")).toBe(334);
    expect(ceilMinor(0.3334, "KWD")).toBe(0.334);
  });

  it("never rounds a large amount down", () => {
    expect(ceilMinor(11_659_549_637.948948, "KWD")).toBe(11_659_549_637.949);
    expect(ceilMinor(999_999_999.9995, "KWD")).toBe(1_000_000_000);
    expect(ceilMinor(999_999_999.999, "KWD")).toBe(999_999_999.999);
  });
});
