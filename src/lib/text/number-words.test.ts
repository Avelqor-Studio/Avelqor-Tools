import { describe, expect, it } from "vitest";
import {
  checkWords,
  currencyWords,
  groupedNumber,
  integerWords,
  letterCase,
  MAX_INTEGER_DIGITS,
  numberWords,
  type ParsedNumber,
  parseNumber,
} from "./number-words";

const US = { and: false };
const UK = { and: true };

function parsed(text: string, maxDecimals?: number): ParsedNumber {
  const result = parseNumber(text, maxDecimals);
  if (!result.ok) throw new Error(`${text}: ${result.error}`);
  return result.value;
}

// An independent speller for the cross-check: recursive division with BigInt, splitting at the
// largest power of a thousand, where the engine walks groups of three digits from a string.
const SMALL =
  "zero one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen seventeen eighteen nineteen".split(
    " ",
  );
const DECADES = "_ _ twenty thirty forty fifty sixty seventy eighty ninety".split(" ");
const POWERS = ["thousand", "million", "billion", "trillion", "quadrillion", "quintillion"];

function spell(n: bigint, and: boolean): string {
  if (n < 20n) return SMALL[Number(n)] as string;
  if (n < 100n) {
    const ones = n % 10n;
    return `${DECADES[Number(n / 10n)]}${ones === 0n ? "" : `-${SMALL[Number(ones)]}`}`;
  }
  if (n < 1000n) {
    const rest = n % 100n;
    const head = `${SMALL[Number(n / 100n)]} hundred`;
    return rest === 0n ? head : `${head}${and ? " and" : ""} ${spell(rest, and)}`;
  }
  let power = 0;
  let size = 1000n;
  while (n >= size * 1000n) {
    size *= 1000n;
    power += 1;
  }
  const rest = n % size;
  const head = `${spell(n / size, and)} ${POWERS[power]}`;
  if (rest === 0n) return head;
  return `${head}${and && rest < 100n ? " and" : ""} ${spell(rest, and)}`;
}

/** A pseudo-random generator with a fixed seed, so a failure can be replayed. */
function random(seed: number): () => number {
  let state = seed;
  return () => {
    state = (state * 1103515245 + 12345) % 2147483648;
    return state / 2147483648;
  };
}

describe("parseNumber", () => {
  it.each([
    ["1234.56", false, "1234", "56"],
    ["1,234.56", false, "1234", "56"],
    ["1 234 567", false, "1234567", ""],
    ["1\u00a0234", false, "1234", ""],
    ["1\u202f234", false, "1234", ""],
    ["$1,234.56", false, "1234", "56"],
    ["£ 5", false, "5", ""],
    ["€0.5", false, "0", "5"],
    ["-$12", true, "12", ""],
    ["$-12", true, "12", ""],
    ["\u221212.5", true, "12", "5"],
    ["+7", false, "7", ""],
    [" 42 ", false, "42", ""],
    [".5", false, "0", "5"],
    ["5.", false, "5", ""],
    ["007", false, "7", ""],
    ["000", false, "0", ""],
    ["1.50", false, "1", "50"],
    ["-0", false, "0", ""],
    ["-0.000", false, "0", "000"],
  ])("reads %j", (text, negative, integer, fraction) => {
    expect(parsed(text)).toMatchObject({ negative, integer, fraction });
  });

  it.each([
    ["", "empty"],
    ["   ", "empty"],
    ["abc", "format"],
    ["12a", "format"],
    ["1e6", "format"],
    ["1.2.3", "format"],
    [".", "format"],
    ["+-5", "format"],
    ["5-", "format"],
    ["--5", "format"],
    ["$$5", "format"],
    ["¥5", "format"],
    ["1,5", "separator"],
    ["12,34", "separator"],
    ["1,2345", "separator"],
    ["1,234,5", "separator"],
    ["1,234 567", "separator"],
    ["1 .5", "separator"],
    ["1.234,56", "separator"],
    ["1.5 0", "separator"],
    [",123", "format"],
  ])("refuses %j (%s)", (text, error) => {
    expect(parseNumber(text)).toEqual({ ok: false, error });
  });

  it("caps the digits before and after the point", () => {
    const max = "9".repeat(MAX_INTEGER_DIGITS);
    expect(parsed(max).integer).toBe(max);
    expect(parsed(`000${max}`).integer).toBe(max);
    expect(parseNumber(`1${max}`)).toEqual({ ok: false, error: "tooLarge" });
    expect(parsed("0.1234567890").fraction).toBe("1234567890");
    expect(parseNumber("0.12345678901")).toEqual({ ok: false, error: "tooManyDecimals" });
    expect(parsed("1.25", 2).fraction).toBe("25");
    expect(parseNumber("1.255", 2)).toEqual({ ok: false, error: "tooManyDecimals" });
  });

  it("keeps the symbol and whether the number was grouped", () => {
    expect(parsed("-£1,234.5")).toEqual({
      negative: true,
      integer: "1234",
      fraction: "5",
      symbol: "£",
      grouped: true,
    });
    expect(parsed("1234")).toMatchObject({ symbol: "", grouped: false });
    expect(parsed("1 234")).toMatchObject({ grouped: true });
    expect(parsed(".5")).toMatchObject({ grouped: false });
  });
});

describe("integerWords", () => {
  it.each([
    ["0", "zero", "zero"],
    ["7", "seven", "seven"],
    ["13", "thirteen", "thirteen"],
    ["20", "twenty", "twenty"],
    ["21", "twenty-one", "twenty-one"],
    ["99", "ninety-nine", "ninety-nine"],
    ["100", "one hundred", "one hundred"],
    ["101", "one hundred one", "one hundred and one"],
    ["110", "one hundred ten", "one hundred and ten"],
    ["999", "nine hundred ninety-nine", "nine hundred and ninety-nine"],
    ["1000", "one thousand", "one thousand"],
    ["1001", "one thousand one", "one thousand and one"],
    ["1100", "one thousand one hundred", "one thousand one hundred"],
    ["1234", "one thousand two hundred thirty-four", "one thousand two hundred and thirty-four"],
    ["2000050", "two million fifty", "two million and fifty"],
    ["1005000", "one million five thousand", "one million five thousand"],
    ["1000000000", "one billion", "one billion"],
    ["1000000000000000000", "one quintillion", "one quintillion"],
  ])("%s", (digits, american, british) => {
    expect(integerWords(digits, US)).toBe(american);
    expect(integerWords(digits, UK)).toBe(british);
  });

  it("writes the largest number", () => {
    const words = integerWords("9".repeat(MAX_INTEGER_DIGITS), US);
    expect(words.startsWith("nine hundred ninety-nine quintillion")).toBe(true);
    expect(words.endsWith("thousand nine hundred ninety-nine")).toBe(true);
  });

  it("refuses what is not a whole number of its digits", () => {
    for (const digits of ["", "01", "1.5", "-1", "1".repeat(MAX_INTEGER_DIGITS + 1)]) {
      expect(() => integerWords(digits, US)).toThrow(RangeError);
    }
  });

  it("matches an independent speller on random numbers of every length", () => {
    const next = random(151);
    for (let i = 0; i < 2000; i += 1) {
      const length = 1 + Math.floor(next() * MAX_INTEGER_DIGITS);
      let digits = String(1 + Math.floor(next() * 9));
      for (let d = 1; d < length; d += 1) {
        // Zeros are drawn more often, so empty groups and round numbers come up.
        digits += next() < 0.4 ? "0" : String(Math.floor(next() * 10));
      }
      for (const and of [false, true]) {
        expect(integerWords(digits, { and }), digits).toBe(spell(BigInt(digits), and));
      }
    }
  });
});

describe("numberWords", () => {
  it.each([
    ["1234.56", "one thousand two hundred thirty-four point five six"],
    ["0.05", "zero point zero five"],
    [".5", "zero point five"],
    ["1.50", "one point five zero"],
    ["-12", "minus twelve"],
    ["-0", "zero"],
    ["3.1415926535", "three point one four one five nine two six five three five"],
  ])("%s", (text, words) => {
    expect(numberWords(parsed(text), US)).toBe(words);
  });

  it("puts British and in the whole part only", () => {
    expect(numberWords(parsed("105.5"), UK)).toBe("one hundred and five point five");
  });
});

describe("currencyWords", () => {
  it.each([
    ["1234.56", "USD", "one thousand two hundred thirty-four dollars and fifty-six cents"],
    ["1", "CAD", "one dollar"],
    ["1.01", "AUD", "one dollar and one cent"],
    ["0.5", "NZD", "fifty cents"],
    ["0", "USD", "zero dollars"],
    ["0.00", "USD", "zero dollars"],
    ["20.00", "USD", "twenty dollars"],
    ["1.01", "GBP", "one pound and one penny"],
    ["2.02", "GBP", "two pounds and two pence"],
    ["0.99", "GBP", "ninety-nine pence"],
    ["1.10", "EUR", "one euro and ten cents"],
    ["1000000", "EUR", "one million euros"],
  ] as const)("%s %s", (text, currency, words) => {
    expect(currencyWords(parsed(text), currency, US)).toBe(words);
  });

  it("puts British and in each part", () => {
    expect(currencyWords(parsed("105.15"), "GBP", UK)).toBe(
      "one hundred and five pounds and fifteen pence",
    );
  });

  it("refuses negative amounts and fractions of a cent", () => {
    expect(() => currencyWords(parsed("-1"), "USD", US)).toThrow(RangeError);
    expect(() => currencyWords(parsed("1.005"), "USD", US)).toThrow(RangeError);
  });
});

describe("checkWords", () => {
  it.each([
    ["1234.56", "one thousand two hundred thirty-four and 56/100"],
    ["100", "one hundred and 00/100"],
    ["0.5", "zero and 50/100"],
    ["7.05", "seven and 05/100"],
  ])("%s", (text, words) => {
    expect(checkWords(parsed(text), US)).toBe(words);
  });

  it("refuses negative amounts and fractions of a cent", () => {
    expect(() => checkWords(parsed("-1"), US)).toThrow(RangeError);
    expect(() => checkWords(parsed("1.005"), US)).toThrow(RangeError);
  });
});

describe("letterCase", () => {
  const words = "one hundred and twenty-four and 56/100";
  it.each([
    ["lower", words],
    ["sentence", "One hundred and twenty-four and 56/100"],
    ["title", "One Hundred and Twenty-Four and 56/100"],
    ["upper", "ONE HUNDRED AND TWENTY-FOUR AND 56/100"],
  ] as const)("%s", (kind, expected) => {
    expect(letterCase(words, kind)).toBe(expected);
  });

  it("capitalises minus and point in title case", () => {
    expect(letterCase("minus one point five", "title")).toBe("Minus One Point Five");
  });
});

describe("groupedNumber", () => {
  it.each([
    ["1234567.891", "1,234,567.891"],
    ["999", "999"],
    ["1000", "1,000"],
    ["-12.5", "-12.5"],
    ["-$1234", "-$1,234"],
    ["€0.5", "€0.5"],
    ["0.50", "0.50"],
    [`1${"0".repeat(20)}`, "100,000,000,000,000,000,000"],
  ])("%s", (text, expected) => {
    expect(groupedNumber(parsed(text))).toBe(expected);
  });
});
