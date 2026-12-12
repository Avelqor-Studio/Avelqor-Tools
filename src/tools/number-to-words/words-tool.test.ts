import { describe, expect, it } from "vitest";
import { t } from "../../i18n";
import { example } from "./example";
import tool from "./tool";
import { codec, defaultDraft, evaluate, readFragment, type WordsDraft } from "./words-tool";

const draft = (changes: Partial<WordsDraft>): WordsDraft => ({ ...defaultDraft(), ...changes });

function words(changes: Partial<WordsDraft>): string {
  const outcome = evaluate(draft(changes), "en");
  if (!outcome.ok) throw new Error(outcome.error);
  return outcome.view.words;
}

function error(changes: Partial<WordsDraft>): string {
  const outcome = evaluate(draft(changes), "en");
  if (outcome.ok) throw new Error(`expected an error, got ${outcome.view.words}`);
  return outcome.error;
}

describe("evaluate", () => {
  it("opens with 1,234.56 in words", () => {
    const outcome = evaluate(defaultDraft(), "en");
    expect(outcome).toMatchObject({
      ok: true,
      view: {
        words: "one thousand two hundred thirty-four point five six",
        read: "1,234.56",
        pointHint: null,
      },
    });
  });

  it("writes each style, currency, and and letter case", () => {
    expect(words({ style: "currency" })).toBe(
      "one thousand two hundred thirty-four dollars and fifty-six cents",
    );
    expect(words({ style: "currency", currency: "GBP", and: true })).toBe(
      "one thousand two hundred and thirty-four pounds and fifty-six pence",
    );
    expect(words({ style: "currency", currency: "EUR", number: "1" })).toBe("one euro");
    expect(words({ style: "check", letterCase: "sentence" })).toBe(
      "One thousand two hundred thirty-four and 56/100",
    );
    expect(words({ style: "check", letterCase: "upper", number: "$500" })).toBe(
      "FIVE HUNDRED AND 00/100",
    );
    expect(words({ letterCase: "title", number: "-21" })).toBe("Minus Twenty-One");
  });

  it("leaves British and off a check, and adds only to an amount", () => {
    expect(words({ style: "check", and: true, number: "105.5" })).toBe(
      "one hundred five and 50/100",
    );
    expect(words({ style: "words", and: true, number: "105" })).toBe("one hundred and five");
    expect(words({ style: "currency", only: true, currency: "GBP", number: "56.23" })).toBe(
      "fifty-six pounds and twenty-three pence only",
    );
    expect(words({ style: "words", only: true, number: "56" })).toBe("fifty-six");
    expect(words({ style: "check", only: true, number: "56" })).toBe("fifty-six and 00/100");
  });

  it("refuses a symbol that does not match the currency", () => {
    expect(error({ style: "currency", number: "£12" })).toBe(
      t("nw.error.symbol", { symbol: "£", currency: "US dollar" }),
    );
    expect(error({ style: "currency", currency: "GBP", number: "€12" })).toContain(
      "Pound sterling",
    );
    expect(words({ style: "currency", currency: "GBP", number: "£12" })).toBe("twelve pounds");
    expect(words({ style: "currency", currency: "AUD", number: "$12" })).toBe("twelve dollars");
    expect(words({ style: "words", number: "£12" })).toBe("twelve");
    expect(words({ style: "check", number: "$12" })).toBe("twelve and 00/100");
  });

  it("hints at thousands for a point followed by 3 digits", () => {
    const hint = (number: string, style: WordsDraft["style"] = "words") => {
      const outcome = evaluate(draft({ number, style }), "en");
      return outcome.ok ? outcome.view.pointHint : "error";
    };
    expect(hint("1.500")).toBe(t("nw.pointHint", { number: "1,500" }));
    expect(hint("-250.000")).toBe(t("nw.pointHint", { number: "-250,000" }));
    expect(hint("1.500", "currency")).toBe("error");
    for (const number of ["1.5", "1.5000", "0.500", "1,000.500", "1000.500"]) {
      expect(hint(number), number).toBeNull();
    }
  });

  it("gives each message", () => {
    expect(error({ number: "" })).toBe(t("nw.error.empty"));
    expect(error({ number: "12abc" })).toBe(t("nw.error.format"));
    expect(error({ number: "1,5" })).toBe(t("nw.error.separator"));
    expect(error({ number: "1".repeat(22) })).toBe(t("nw.error.tooLarge", { max: "21" }));
    expect(error({ number: "0.12345678901" })).toBe(t("nw.error.tooManyDecimals", { max: "10" }));
    expect(error({ number: "1.005", style: "currency" })).toContain(t("nw.error.cents"));
    expect(error({ number: "1.005", style: "check" })).toBe(
      `${t("nw.error.cents")} ${t("nw.pointHint", { number: "1,005" })}`,
    );
    expect(error({ number: "0.005", style: "currency" })).toBe(t("nw.error.cents"));
    expect(error({ number: "1.0055", style: "currency" })).toBe(t("nw.error.cents"));
    expect(error({ number: "€12", style: "check" })).toBe(
      t("nw.error.checkSymbol", { symbol: "€" }),
    );
    expect(words({ number: "\u22125" })).toBe("minus five");
    expect(error({ number: "-5", style: "currency" })).toBe(t("nw.error.negative"));
    expect(error({ number: "-5", style: "check" })).toBe(t("nw.error.negative"));
  });

  it("fills every placeholder in the messages", () => {
    for (const number of ["", "x", "1,5", "1".repeat(22), "0.12345678901"]) {
      expect(error({ number })).not.toMatch(/[{}]/u);
    }
  });

  it("writes minus zero as zero, also as money", () => {
    expect(words({ number: "-0.00", style: "currency" })).toBe("zero dollars");
  });
});

describe("share link", () => {
  it("round-trips a draft", () => {
    const state = draft({
      number: "1,000,005.5",
      style: "currency",
      currency: "NZD",
      and: true,
      letterCase: "title",
    });
    const hash = codec.encode({ ...state, only: true });
    expect(readFragment(`#${hash}`)).toEqual({ draft: { ...state, only: true }, invalid: false });
  });

  it("flags values that are not allowed", () => {
    const { draft: state, invalid } = readFragment("#v=1&s=poem&c=XYZ");
    expect(invalid).toBe(true);
    expect(state.style).toBe("words");
    expect(state.currency).toBe("USD");
  });

  it("is registered on the tool", () => {
    expect(tool.stateKeys).toEqual({
      only: "o",
      number: "n",
      style: "s",
      currency: "c",
      and: "a",
      letterCase: "l",
    });
  });
});

describe("example", () => {
  type Written = Record<string, Record<string, unknown>>;
  it("writes each number in every style it can take", () => {
    const result = example.compute({ main: "1234.56", negative: "-3.5" }) as Written;
    expect(result["main"]).toEqual({
      read: "1,234.56",
      words: "one thousand two hundred thirty-four point five six",
      british: "one thousand two hundred and thirty-four point five six",
      currency: "one thousand two hundred thirty-four dollars and fifty-six cents",
      sentence: "One thousand two hundred thirty-four dollars and fifty-six cents",
      title: "One Thousand Two Hundred Thirty-Four Dollars and Fifty-Six Cents",
      upper: "ONE THOUSAND TWO HUNDRED THIRTY-FOUR DOLLARS AND FIFTY-SIX CENTS",
      gbp: "one thousand two hundred thirty-four pounds and fifty-six pence",
      gbpOnly: "One thousand two hundred thirty-four pounds and fifty-six pence only",
      eur: "one thousand two hundred thirty-four euros and fifty-six cents",
      check: "One thousand two hundred thirty-four and 56/100",
    });
    expect(result["negative"]).toEqual({
      read: "-3.5",
      words: "minus three point five",
      british: "minus three point five",
    });
  });

  it("names large numbers and gives the limits", () => {
    const result = example.compute({}) as Written;
    expect(result["scales"]?.["billion"]).toEqual({
      name: "billion",
      zeros: "9",
      number: "1,000,000,000",
    });
    expect(Object.keys(result["scales"] ?? {})).toHaveLength(6);
    expect(result["limits"]).toMatchObject({ digits: "21", decimals: "10" });
    expect(result["limits"]?.["largest"]).toBe("nine hundred ninety-nine quintillion");
  });

  it("names the input it cannot use", () => {
    expect(() => example.compute({ main: 12 })).toThrow(/"main"/u);
    expect(() => example.compute({ main: "1,5" })).toThrow(/"main"/u);
  });
});
