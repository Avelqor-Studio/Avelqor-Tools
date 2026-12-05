import { describe, expect, it } from "vitest";
import { fillPlaceholders, hasPlaceholder, type PlaceholderPath } from "./placeholders";

const names = (path: PlaceholderPath) => `<${path.name}>`;

describe("fillPlaceholders", () => {
  it("replaces example and result paths, with spaces inside the braces", () => {
    expect(
      fillPlaceholders("{{example.principal}} grows to {{ result.final.balance }}.", names),
    ).toBe("<example.principal> grows to <result.final.balance>.");
  });

  it("passes the parsed root and keys", () => {
    const seen: PlaceholderPath[] = [];
    fillPlaceholders("{{result.schedule.lastYear}}", (path) => {
      seen.push(path);
      return "";
    });
    expect(seen).toEqual([
      { root: "result", keys: ["schedule", "lastYear"], name: "result.schedule.lastYear" },
    ]);
  });

  it("leaves text without placeholders alone", () => {
    expect(fillPlaceholders("No numbers { here } or }} there.", names)).toBe(
      "No numbers { here } or }} there.",
    );
  });

  it("never reads an inserted value as a placeholder", () => {
    expect(fillPlaceholders("{{example.note}}", () => "{{result.total}} <b>")).toBe(
      "{{result.total}} <b>",
    );
  });

  it.each(["{{total}}", "{{result}}", "{{result.year10}}", "{{write: answer}}", "{{}}"])(
    "throws on the malformed %j",
    (text) => {
      expect(() => fillPlaceholders(`Value: ${text}`, names)).toThrow(
        `placeholder "${text}" must be {{result.<path>}} or {{example.<path>}}`,
      );
    },
  );

  it("throws on an unclosed placeholder", () => {
    expect(() => fillPlaceholders("Balance: {{result.total and more", names)).toThrow(
      'unclosed placeholder at "{{result.total and more"',
    );
  });

  describe("a value that ends with a period, before a template period", () => {
    const RLM = "\u200F";
    const FSI = "\u2068";
    const PDI = "\u2069";
    const sar = () => "12,500.00 ر.س.";

    it("keeps one period", () => {
      expect(fillPlaceholders("المبيعات {{result.sales}}.", sar)).toBe("المبيعات 12,500.00 ر.س.");
    });

    it("keeps one period when the value ends in RLM and an isolate", () => {
      const value = `${FSI}${RLM}12,500.00 ر.س.${RLM}${PDI}`;
      expect(fillPlaceholders("المبيعات {{result.sales}}. ثم", () => value)).toBe(
        `المبيعات ${value} ثم`,
      );
    });

    it("leaves a value that does not end with a period alone", () => {
      expect(fillPlaceholders("Total {{result.sales}}.", () => "$12,500.00")).toBe(
        "Total $12,500.00.",
      );
      expect(fillPlaceholders("Total {{result.sales}}.", () => `${FSI}$12.5${PDI}`)).toBe(
        `Total ${FSI}$12.5${PDI}.`,
      );
    });

    it("leaves a doubled period elsewhere in the template alone", () => {
      expect(fillPlaceholders("Wait.. {{result.sales}} and.. more.", sar)).toBe(
        "Wait.. 12,500.00 ر.س. and.. more.",
      );
    });

    it("drops only the template period right after the placeholder", () => {
      expect(fillPlaceholders("{{result.sales}} .", sar)).toBe("12,500.00 ر.س. .");
      expect(fillPlaceholders("{{result.sales}}..", sar)).toBe("12,500.00 ر.س..");
    });
  });

  it("passes on errors from resolve", () => {
    expect(() =>
      fillPlaceholders("{{result.total}}", () => {
        throw new Error("no value");
      }),
    ).toThrow("no value");
  });
});

describe("hasPlaceholder", () => {
  it("finds a placeholder anywhere, every time", () => {
    expect(hasPlaceholder("{{example.a}} years")).toBe(true);
    expect(hasPlaceholder("{{example.a}} years")).toBe(true);
    expect(hasPlaceholder("10 years")).toBe(false);
  });
});
