import { describe, expect, it } from "vitest";
import { readCode128, readEan } from "./barcode-test-helpers";
import { checkDigit } from "./check-digit";
import { checkValue, MAX_TEXT, PATTERNS, symbolValues } from "./code128";
import { G_CODES, L_CODES, PARITY, R_CODES } from "./ean";
import { type Barcode, encodeBarcode } from "./index";

const encoded = (...args: Parameters<typeof encodeBarcode>): Barcode => {
  const result = encodeBarcode(...args);
  if (!result.ok) throw new Error(`expected a barcode, got ${JSON.stringify(result.issue)}`);
  return result.barcode;
};
const issueOf = (...args: Parameters<typeof encodeBarcode>) => {
  const result = encodeBarcode(...args);
  if (result.ok) throw new Error("expected an issue");
  return result.issue;
};

describe("checkDigit", () => {
  it("matches GS1's worked examples", () => {
    // GTIN-13: 6·1 + 2·3 + 9·1 + 1·3 + 0·1 + 4·3 + 1·1 + 5·3 + 0·1 + 0·3 + 2·1 + 1·3 = 57 → 60 − 57 = 3.
    expect(checkDigit("629104150021")).toBe(3);
    // GTIN-12: (6+4+4+2+0+2)·3 + (1+1+1+1+2) = 60 → 0.
    expect(checkDigit("61414121022")).toBe(0);
  });

  it("weights from the right, whatever the length", () => {
    // EAN-8: 9·3 + 6 + 3·3 + 8 + 5·3 + 0 + 7·3 = 86 → 4.
    expect(checkDigit("9638507")).toBe(4);
    // 4·1 + 0·3 + 0·1 + 6·3 + 3·1 + 8·3 + 1·1 + 3·3 + 3·1 + 3·3 + 3·1 + 1·3 = 77 → 3.
    expect(checkDigit("400638133331")).toBe(3);
    expect(checkDigit("000000000000")).toBe(0);
  });
});

describe("EAN and UPC tables", () => {
  // Entries copied from the published tables, so a wrong entry fails here and not only in the
  // round trip through the test decoder, which reads the same tables.
  it("matches published entries", () => {
    expect([L_CODES[0], L_CODES[9], G_CODES[0], R_CODES[0]]).toEqual([
      "0001101",
      "0001011",
      "0100111",
      "1110010",
    ]);
    expect([PARITY[0], PARITY[9]]).toEqual(["LLLLLL", "LGGLGL"]);
  });

  it("has digit symbols of 7 modules with two bars, odd parity in L and even in G", () => {
    for (let digit = 0; digit < 10; digit++) {
      const l = L_CODES[digit] ?? "";
      const g = G_CODES[digit] ?? "";
      const r = R_CODES[digit] ?? "";
      for (const code of [l, g, r]) expect(code).toMatch(/^[01]{7}$/);
      expect(l.replaceAll("0", "").length % 2).toBe(1);
      expect(g.replaceAll("0", "").length % 2).toBe(0);
      // Left-half symbols start with a space and end with a bar; right-half ones the reverse.
      expect(l.startsWith("0") && l.endsWith("1")).toBe(true);
      expect(r.startsWith("1") && r.endsWith("0")).toBe(true);
    }
    expect(new Set([...L_CODES, ...G_CODES, ...R_CODES]).size).toBe(30);
  });

  it("gives each first digit its own parity, all L for 0 (UPC-A)", () => {
    expect(PARITY[0]).toBe("LLLLLL");
    expect(new Set(PARITY).size).toBe(10);
    for (const pattern of PARITY) expect(pattern.startsWith("L")).toBe(true);
  });
});

describe("encodeBarcode: EAN-13, UPC-A, EAN-8", () => {
  it("adds the check digit and draws GS1's GTIN-13 example", () => {
    const barcode = encoded("ean13", "629104150021");
    expect(barcode.data).toBe("6291041500213");
    expect(barcode.check).toEqual({ digit: 3, typed: false });
    expect(barcode.modules).toHaveLength(11 + 95 + 7);
    expect(readEan(barcode.modules, "ean13")).toBe("6291041500213");
  });

  it("checks a typed check digit and names the expected one", () => {
    expect(encoded("ean13", "6291041500213").check).toEqual({ digit: 3, typed: true });
    expect(issueOf("ean13", "6291041500215")).toEqual({ code: "check", expected: 3, typed: 5 });
    expect(issueOf("upca", "614141210221")).toEqual({ code: "check", expected: 0, typed: 1 });
  });

  it("draws UPC-A as EAN-13 with a leading 0, its first and last digit outside", () => {
    const barcode = encoded("upca", "61414121022");
    expect(barcode.data).toBe("614141210220");
    expect(barcode.modules).toHaveLength(9 + 95 + 9);
    expect(readEan(barcode.modules, "upca")).toBe("614141210220");
    const labels = barcode.labels.map((label) => label.text).join("");
    expect(labels).toBe("614141210220");
    expect(barcode.labels[0]?.center).toBeLessThan(9);
    expect(barcode.labels.at(-1)?.center).toBeGreaterThan(9 + 95);
    // Start, middle and end guards plus the first and last digit's symbols.
    expect(barcode.long).toHaveLength(5);
  });

  it("draws EAN-8 in four L and four R digits", () => {
    const barcode = encoded("ean8", "9638507");
    expect(barcode.data).toBe("96385074");
    expect(barcode.modules).toHaveLength(7 + 67 + 7);
    expect(readEan(barcode.modules, "ean8")).toBe("96385074");
    expect(barcode.labels.map((label) => label.text).join("")).toBe("96385074");
  });

  it("decodes every first digit's parity and a spread of numbers", () => {
    for (let first = 0; first < 10; first++) {
      for (const rest of ["00000000000", "12345678901", "98765432109", "55555555555"]) {
        const number = `${first}${rest}`;
        const barcode = encoded("ean13", number);
        expect(readEan(barcode.modules, "ean13")).toBe(number + checkDigit(number));
      }
    }
    for (const number of ["00000000000", "03600029145", "12345678901", "99999999999"]) {
      expect(readEan(encoded("upca", number).modules, "upca")).toBe(number + checkDigit(number));
    }
    for (const number of ["0000000", "1234567", "5512345", "9999999"]) {
      expect(readEan(encoded("ean8", number).modules, "ean8")).toBe(number + checkDigit(number));
    }
  });

  it("ignores spaces and hyphens, and reports empty, non-digit and wrong-length input", () => {
    expect(encoded("ean13", "629-104 150021").data).toBe("6291041500213");
    expect(issueOf("ean13", " - ")).toEqual({ code: "empty" });
    expect(issueOf("ean13", "62910415002A")).toEqual({ code: "digit" });
    expect(issueOf("ean13", "62910415002")).toEqual({ code: "length", digits: 12 });
    expect(issueOf("upca", "6141412102201")).toEqual({ code: "length", digits: 11 });
    expect(issueOf("ean8", "963850")).toEqual({ code: "length", digits: 7 });
    // Full-width and other Unicode digits are not 0–9.
    expect(issueOf("ean8", "９６３８５０７")).toEqual({ code: "digit" });
  });
});

describe("Code 128", () => {
  it("matches published entries: values 0 to 2, the three starts and the stop", () => {
    expect(PATTERNS.slice(0, 3)).toEqual(["212222", "222122", "222221"]);
    expect(PATTERNS.slice(103)).toEqual(["211412", "211214", "211232", "2331112"]);
  });

  it("has 107 unique symbols: 11 modules, even bars and odd spaces; a 13-module stop", () => {
    expect(PATTERNS).toHaveLength(107);
    expect(new Set(PATTERNS).size).toBe(107);
    for (const pattern of PATTERNS.slice(0, 106)) {
      expect(pattern).toMatch(/^[1-4]{6}$/);
      const widths = [...pattern].map(Number);
      expect(widths.reduce((a, b) => a + b)).toBe(11);
      const bars = (widths[0] ?? 0) + (widths[2] ?? 0) + (widths[4] ?? 0);
      expect(bars % 2).toBe(0);
    }
    const stop = [...(PATTERNS[106] ?? "")].map(Number);
    expect(stop).toHaveLength(7);
    expect(stop.reduce((a, b) => a + b)).toBe(13);
  });

  it("chooses sets B and C for the fewest symbols, and the check symbol, by hand", () => {
    // SKU- in B (S 51, K 43, U 53, - 13), then CODE C (99) and 10, 42: 7 symbols, not 8 in B.
    // Check: 104 + 51 + 2·43 + 3·53 + 4·13 + 5·99 + 6·10 + 7·42 = 1301 = 12·103 + 65.
    const sku = symbolValues("SKU-1042");
    expect(sku).toEqual([104, 51, 43, 53, 13, 99, 10, 42]);
    expect(checkValue(sku)).toBe(65);
    // Digits only, even count: start C. 105 + 12 + 2·34 + 3·56 = 353 = 3·103 + 44.
    const digits = symbolValues("123456");
    expect(digits).toEqual([105, 12, 34, 56]);
    expect(checkValue(digits)).toBe(44);
    // Odd count: one digit in B, then C for the rest (a tie with C then B; B is kept).
    // 104 + 17 + 2·99 + 3·23 + 4·45 = 568 = 5·103 + 53.
    const odd = symbolValues("12345");
    expect(odd).toEqual([104, 17, 99, 23, 45]);
    expect(checkValue(odd)).toBe(53);
    // Short digit runs stay in B: switching costs more than it saves.
    // 104 + 33 + 2·66 + 3·17 = 320 = 3·103 + 11.
    const short = symbolValues("Ab1");
    expect(short).toEqual([104, 33, 66, 17]);
    expect(checkValue(short)).toBe(11);
    expect(symbolValues("A12B")).toEqual([104, 33, 17, 18, 34]);
    // Four digits in the middle tie (6 symbols either way) and stay in B; six switch to C and back.
    expect(symbolValues("A1234B")).toEqual([104, 33, 17, 18, 19, 20, 34]);
    expect(symbolValues("A123456B")).toEqual([104, 33, 99, 12, 34, 56, 100, 34]);
  });

  it("decodes back to its text for letters, symbols, spaces and digit runs", () => {
    for (const text of [
      "SKU-1042",
      "123456",
      "12345",
      "A",
      "0",
      " ",
      "~",
      "Hello, World!",
      "ABC-abc-1234",
      "0123456789012345678901234567890123456789",
      "Item 42 / Shelf 7B: 1000000",
      "!\"#$%&'()*+,-./:;<=>?@[\\]^_`{|}~",
      "x".repeat(MAX_TEXT),
    ]) {
      const barcode = encoded("code128", text);
      expect(readCode128(barcode.modules)).toBe(text);
      expect(barcode.data).toBe(text);
      expect(barcode.check).toBeNull();
    }
  });

  it("is never longer than the same text all in set B", () => {
    for (const text of ["1", "12", "123", "1234", "a1234", "1234a", "a12b", "12ab34cd5678"]) {
      expect(symbolValues(text).length).toBeLessThanOrEqual(text.length + 1);
    }
  });

  it("reports empty, non-ASCII and too-long text", () => {
    expect(issueOf("code128", "")).toEqual({ code: "empty" });
    expect(issueOf("code128", "Café €5 é")).toEqual({ code: "character", characters: "é€" });
    expect(issueOf("code128", "tab\there")).toEqual({ code: "character", characters: "\t" });
    expect(issueOf("code128", "x".repeat(MAX_TEXT + 1))).toEqual({ code: "long", max: MAX_TEXT });
  });
});
