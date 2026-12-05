import { describe, expect, it } from "vitest";
import { csvField, csvText } from "./csv";
import { localeCurrency } from "./locale-currency";

describe("csvField", () => {
  it("quotes cells with a comma, quote or line break and doubles quotes", () => {
    expect(csvField("plain")).toBe("plain");
    expect(csvField("a,b")).toBe('"a,b"');
    expect(csvField('say "hi"')).toBe('"say ""hi"""');
    expect(csvField("a\nb")).toBe('"a\nb"');
  });
});

describe("csvText", () => {
  it("ends every row, the last included, with CRLF", () => {
    expect(
      csvText([
        ["a", "b,c"],
        ["1", "2"],
      ]),
    ).toBe('a,"b,c"\r\n1,2\r\n');
  });
});

describe("localeCurrency", () => {
  it("follows the region of the locale", () => {
    expect(localeCurrency("en")).toBe("USD");
    expect(localeCurrency("en-GB")).toBe("GBP");
    expect(localeCurrency("de")).toBe("EUR");
    expect(localeCurrency("ar-SA")).toBe("SAR");
    expect(localeCurrency("hi-IN")).toBe("INR");
    expect(localeCurrency("es-AR")).toBe("ARS");
  });

  it("falls back to USD for unlisted regions and bad tags", () => {
    expect(localeCurrency("sw-TZ")).toBe("USD");
    expect(localeCurrency("not a locale")).toBe("USD");
  });
});
