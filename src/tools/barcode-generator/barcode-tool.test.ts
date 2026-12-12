import { describe, expect, it } from "vitest";
import { readCode128, readEan } from "../../lib/barcode/barcode-test-helpers";
import {
  type BarcodeDraft,
  codec,
  dataForType,
  defaultDraft,
  evaluate,
  fileName,
  readFragment,
  svgFile,
} from "./barcode-tool";
import { example } from "./example";

const draft = (overrides: Partial<BarcodeDraft> = {}): BarcodeDraft => ({
  ...defaultDraft(),
  ...overrides,
});
const ok = (input: BarcodeDraft) => {
  const outcome = evaluate(input, "en");
  if (!outcome.ok) throw new Error(`expected a barcode: ${[...outcome.errors.values()]}`);
  return outcome;
};
const errors = (input: BarcodeDraft) => {
  const outcome = evaluate(input, "en");
  if (outcome.ok) throw new Error("expected errors");
  return Object.fromEntries(outcome.errors);
};

describe("barcode page state", () => {
  it("opens on Code 128 with a stock label, the text shown, 3 px bars 100 px high", () => {
    expect(defaultDraft()).toEqual({
      type: "code128",
      data: "SKU-1042",
      text: true,
      width: 3,
      height: 100,
    });
    const outcome = ok(defaultDraft());
    expect(readCode128(outcome.barcode.modules)).toBe("SKU-1042");
    expect(outcome.note).toBeNull();
    expect(outcome.title).toBe("Code 128 barcode: SKU-1042");
  });

  it("swaps in the next type's sample only while the data is the previous sample", () => {
    expect(dataForType(draft(), "ean13")).toBe("629104150021");
    expect(dataForType(draft({ type: "ean13", data: "629104150021" }), "upca")).toBe("61414121022");
    expect(dataForType(draft({ data: "BOX-7" }), "ean13")).toBe("BOX-7");
  });

  it("says whether it added or checked the check digit", () => {
    expect(ok(draft({ type: "ean13", data: "629104150021" })).note).toBe("Check digit 3 added.");
    expect(ok(draft({ type: "upca", data: "614141210220" })).note).toBe(
      "Check digit 0 is correct.",
    );
  });

  it("puts each issue on its field with a message that says what to do", () => {
    expect(errors(draft({ type: "ean13", data: "6291041500215" }))).toEqual({
      data: "The check digit should be 3, not 5. Compare the number with where it came from.",
    });
    expect(errors(draft({ type: "upca", data: "1234" }))).toEqual({
      data: "Enter 11 digits, or 12 with the check digit.",
    });
    expect(errors(draft({ type: "ean8", data: "12a4567" }))).toEqual({
      data: "Enter digits only. Spaces and hyphens are ignored.",
    });
    expect(errors(draft({ data: "" }))).toEqual({ data: "Enter the text to encode." });
    expect(errors(draft({ type: "ean8", data: "" }))).toEqual({
      data: "Enter the number to encode.",
    });
    expect(errors(draft({ data: "Café €" }))).toEqual({
      data: "Code 128 cannot hold these characters: é €. Use letters A to Z and a to z, digits, spaces and US keyboard symbols.",
    });
    // A character that does not show is named by its code point.
    expect(errors(draft({ data: "A B​C\tD" }))["data"]).toMatch(
      /^Code 128 cannot hold these characters: U\+00A0 U\+200B U\+0009\. /,
    );
    expect(errors(draft({ data: "x".repeat(81) }))).toEqual({
      data: "Enter up to 80 characters.",
    });
    expect(errors(draft({ width: 0, height: 19.5 }))).toEqual({
      width: "Enter a whole number from 1 to 10.",
      height: "Enter a whole number from 20 to 500.",
    });
    expect(errors(draft({ width: null, height: null }))).toEqual({
      width: "Enter a whole number from 1 to 10.",
      height: "Enter a whole number from 20 to 500.",
    });
  });

  it("names the files by type", () => {
    expect(fileName("code128", "svg")).toBe("barcode-code-128.svg");
    expect(fileName("ean13", "png")).toBe("barcode-ean-13.png");
    expect(fileName("upca", "png")).toBe("barcode-upc-a.png");
    expect(fileName("ean8", "svg")).toBe("barcode-ean-8.svg");
  });

  it("writes a standalone SVG whose bars decode to the data", () => {
    const outcome = ok(draft({ type: "ean13", data: "629104150021", width: 2, height: 60 }));
    const svg = svgFile(outcome);
    expect(svg).toMatch(/^<svg xmlns="http:\/\/www\.w3\.org\/2000\/svg" width="226" height="/);
    expect(svg).toContain("<title>EAN-13 barcode: 6291041500213</title>");
    // Read the bars back from the path: one rectangle per run of modules, 2 px each.
    const modules = new Uint8Array(outcome.barcode.modules.length);
    for (const [, x, width] of svg.matchAll(/M(\d+) \d+h(\d+)v/g)) {
      modules.fill(1, Number(x) / 2, (Number(x) + Number(width)) / 2);
    }
    expect(readEan(modules, "ean13")).toBe("6291041500213");
    // 13 digits under the bars, the first one in the quiet zone.
    expect(svg.match(/<text /g)).toHaveLength(13);
    expect(ok(draft({ text: false })).layout.labels).toEqual([]);
  });

  it("keeps the guard bars longer than the others only when the text is shown", () => {
    const shown = ok(draft({ type: "ean8", data: "9638507", height: 50 })).layout;
    const heights = new Set(shown.bars.map((bar) => bar.height));
    expect(heights.size).toBe(2);
    const hidden = ok(draft({ type: "ean8", data: "9638507", height: 50, text: false })).layout;
    expect(new Set(hidden.bars.map((bar) => bar.height))).toEqual(new Set([50]));
  });

  it("escapes markup in Code 128 text", () => {
    const svg = svgFile(ok(draft({ data: `<a href="x">&'` })));
    expect(svg).toContain("&#60;a href=&#34;x&#34;&#62;&#38;&#39;");
    expect(svg).not.toContain("<a ");
  });

  it("reads a shared link, and flags a value that is not valid", () => {
    expect(readFragment("#v=1&t=ean8&d=9638507&w=5")).toEqual({
      draft: { type: "ean8", data: "9638507", text: true, width: 5, height: 100 },
      invalid: false,
    });
    expect(readFragment("#v=1&t=qr").invalid).toBe(true);
    expect(codec.encode({ ...codec.defaults, type: "upca", data: "61414121022" })).toBe(
      "v=1&d=61414121022&t=upca",
    );
  });
});

describe("worked example", () => {
  it("computes the full numbers, the check digits and GS1's sums", () => {
    const result = example.compute({
      label: "SKU-1042",
      ean: "629104150021",
      upc: "61414121022",
      short: "9638507",
      width: 3,
    }) as Record<string, Record<string, unknown>>;
    expect(result["ean"]).toMatchObject({ data: "6291041500213", check: 3, sum: 57 });
    expect(result["upc"]).toMatchObject({ data: "614141210220", check: 0, sum: 60 });
    expect(result["short"]).toMatchObject({ data: "96385074", check: 4, sum: 86 });
    // SKU-1042: start, 7 data symbols, check (9 × 11) + stop 13 + quiet zones 2 × 10 = 132.
    expect(result["label"]).toMatchObject({ check: null, modules: 132, pixels: 396 });
  });
});
