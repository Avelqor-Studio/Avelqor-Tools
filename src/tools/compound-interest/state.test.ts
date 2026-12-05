import { describe, expect, it } from "vitest";
import { calculate, NUMBER_RULES, validate } from "./logic";
import {
  CURRENCIES,
  codec,
  DEBOUNCE_MS,
  defaultCurrency,
  FIELDS,
  issueMessage,
  STATE_KEYS,
  shareState,
  toDraft,
  toInput,
} from "./state";

const plain = (value: number) => new Intl.NumberFormat("en").format(value);

describe("fields", () => {
  it("use logic.ts ranges for every number input", () => {
    for (const [key, rule] of Object.entries(NUMBER_RULES)) {
      const field = FIELDS[key as keyof typeof NUMBER_RULES];
      expect(field, key).toMatchObject({ type: "number", min: rule.min, max: rule.max });
    }
  });

  it("default to a valid input: the default case with 10,000 initial", () => {
    const input = toInput(toDraft(codec.defaults));
    expect(validate(input)).toEqual([]);
    expect(calculate(input).finalBalance.toFixed(2)).toBe("31998.32");
  });

  it("have one short fragment key each", () => {
    expect(Object.keys(STATE_KEYS).sort()).toEqual(Object.keys(FIELDS).sort());
    expect(new Set(Object.values(STATE_KEYS)).size).toBe(Object.keys(STATE_KEYS).length);
  });

  it("debounce within the recalculation limit", () => {
    expect(DEBOUNCE_MS).toBeLessThanOrEqual(150);
  });
});

describe("codec", () => {
  it("round-trips every field", () => {
    const state = {
      initialDeposit: 2500.5,
      monthlyContribution: 75.25,
      annualRate: 4.125,
      compounding: "daily",
      years: 30,
      months: 6,
      timing: "start",
      contributionIncrease: 2.5,
      currency: "EUR",
    } as const;
    const hash = codec.encode(state);
    expect(hash).toBe("v=1&c=EUR&d=2500.5&f=daily&g=2.5&m=75.25&n=6&r=4.125&t=start&y=30");
    expect(codec.decode(hash)).toEqual({ state, issues: [] });
  });

  it("round-trips every offered currency", () => {
    for (const currency of CURRENCIES) {
      const hash = codec.encode({ ...codec.defaults, currency });
      expect(hash).toBe(`v=1&c=${currency}`);
      expect(codec.decode(hash)).toEqual({ state: { ...codec.defaults, currency }, issues: [] });
    }
  });

  it("reports an unknown currency and keeps the default", () => {
    const { state, issues } = codec.decode("v=1&c=XYZ");
    expect(state.currency).toBe("auto");
    expect(issues).toEqual([{ kind: "invalid", key: "c", field: "currency" }]);
  });

  it("appends SAR, EGP and AED, so every older link decodes as before", () => {
    // The original 15 currencies, in their order: a link holds the code, never a position.
    const before = "USD EUR GBP JPY CHF CAD AUD CNY INR BRL MXN SEK NOK PLN TRY".split(" ");
    expect(CURRENCIES).toEqual([...before, "SAR", "EGP", "AED"]);
    const old = "v=1&d=2500&m=50&r=4.5&f=quarterly&y=7&n=3&t=start&g=2&c=TRY";
    expect(codec.decode(old)).toEqual({
      state: {
        initialDeposit: 2500,
        monthlyContribution: 50,
        annualRate: 4.5,
        compounding: "quarterly",
        years: 7,
        months: 3,
        timing: "start",
        contributionIncrease: 2,
        currency: "TRY",
      },
      issues: [],
    });
    for (const code of before) expect(codec.decode(`v=1&c=${code}`).issues, code).toEqual([]);
    expect(codec.decode("v=1&c=SAR").state.currency).toBe("SAR");
  });
});

describe("defaultCurrency", () => {
  it("follows the locale's region", () => {
    expect(defaultCurrency("en")).toBe("USD");
    expect(defaultCurrency("en-GB")).toBe("GBP");
    expect(defaultCurrency("de")).toBe("EUR");
    expect(defaultCurrency("fr-CH")).toBe("CHF");
    expect(defaultCurrency("tr-TR")).toBe("TRY");
    expect(defaultCurrency("ja")).toBe("JPY");
  });

  it("gives the Arabic page SAR through its currency locale, ar-SA", () => {
    // `ar` alone maximizes to ar-Arab-EG, so the page passes ar-SA (ToolIsland's currencyLocale).
    expect(defaultCurrency("ar-SA")).toBe("SAR");
    expect(defaultCurrency("ar")).toBe("EGP");
    expect(defaultCurrency("ar-AE")).toBe("AED");
  });

  it("falls back to USD for regions not offered and bad tags", () => {
    expect(defaultCurrency("es-AR")).toBe("USD");
    expect(defaultCurrency("not a locale")).toBe("USD");
  });

  it("only returns offered currencies", () => {
    for (const locale of ["en", "de-AT", "pt-BR", "sv", "nb", "pl", "hi-IN", "zh-CN"]) {
      expect(CURRENCIES).toContain(defaultCurrency(locale));
    }
  });
});

describe("toInput", () => {
  it("treats empty required fields as not a number and empty optional ones as 0", () => {
    const draft = { ...toDraft(codec.defaults), annualRate: null, months: null };
    const input = toInput({ ...draft, contributionIncrease: null });
    expect(input.annualRate).toBeNaN();
    expect(input.months).toBe(0);
    expect(input.contributionIncrease).toBe(0);
    expect(validate(input)).toEqual([{ key: "annualRate", code: "number" }]);
  });
});

describe("shareState", () => {
  const defaults = toInput(toDraft(codec.defaults));

  it("keeps the default state's fragment empty", () => {
    expect(codec.encode(shareState(defaults, "auto", "de-DE"))).toBe("");
  });

  it("writes the shown currency once any value changed", () => {
    const state = shareState({ ...defaults, years: 20 }, "auto", "de-DE");
    expect(codec.encode(state)).toBe("v=1&c=EUR&y=20");
  });

  it("writes a chosen currency even with default values", () => {
    expect(codec.encode(shareState(defaults, "GBP", "en-US"))).toBe("v=1&c=GBP");
  });
});

describe("issueMessage", () => {
  it("words each issue code", () => {
    expect(issueMessage({ key: "years", code: "range" }, "en", plain)).toBe(
      "Enter a number from 1 to 100.",
    );
    expect(issueMessage({ key: "initialDeposit", code: "range" }, "en", plain)).toBe(
      "Enter a number from 0 to 1,000,000,000.",
    );
    expect(issueMessage({ key: "years", code: "decimals" }, "en", plain)).toBe(
      "Enter a whole number.",
    );
    expect(issueMessage({ key: "annualRate", code: "decimals" }, "en", plain)).toBe(
      "Use at most 3 decimal places.",
    );
    expect(issueMessage({ key: "annualRate", code: "number" }, "en", plain)).toBe(
      "Enter a number.",
    );
    expect(issueMessage({ key: "timing", code: "choice" }, "en", plain)).toBe(
      "Choose one of the options.",
    );
  });
});
