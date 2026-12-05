import { describe, expect, it } from "vitest";
import { CURRENCY_CODES, LOAN_NUMBER_RULES, validateLoan } from "../../lib/finance";
import {
  codec,
  DEBOUNCE_MS,
  FIELDS,
  issueField,
  issueMessage,
  STATE_KEYS,
  shareState,
  shownCurrency,
  toDraft,
  toInput,
} from "./state";

const plain = (value: number) => new Intl.NumberFormat("en").format(value);
const DAY = "2026-04-15";

describe("fields", () => {
  it("use the engine's ranges for the amounts", () => {
    for (const key of ["principal", "extraPayment"] as const) {
      expect(FIELDS[key], key).toMatchObject({
        type: "number",
        min: LOAN_NUMBER_RULES[key].min,
        max: LOAN_NUMBER_RULES[key].max,
      });
    }
    expect(FIELDS.annualRate).toMatchObject({ min: 0, max: 100 });
  });

  it("default to a valid input that is not tied to a country", () => {
    const input = toInput(toDraft(codec.defaults), "USD", DAY);
    expect(validateLoan(input)).toEqual([]);
    expect(input).toMatchObject({ principal: 20_000, annualRate: 6, termMonths: 60 });
    expect(codec.defaults.currency).toBe("auto");
    expect(codec.defaults.firstPaymentDate).toBe("");
  });

  it("offer every ISO 4217 code the finance model has, plus auto", () => {
    expect(FIELDS.currency.values).toEqual(["auto", ...CURRENCY_CODES]);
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
  it("round-trips every field, KWD's third decimal and the date included", () => {
    const state = {
      principal: 12_345.678,
      annualRate: 4.125,
      years: 12,
      months: 7,
      frequency: "biweekly",
      extraPayment: 50.5,
      firstPaymentDate: "2027-01-31",
      currency: "KWD",
    } as const;
    expect(codec.decode(codec.encode(state)).state).toEqual(state);
  });

  it("writes nothing for the defaults and restores them from nothing", () => {
    expect(codec.encode(codec.defaults)).toBe("");
    expect(codec.decode("").state).toEqual(codec.defaults);
  });

  it("replaces unknown currencies and frequencies with the default and reports them", () => {
    const { state, issues } = codec.decode("#v=1&c=ANG&f=daily");
    expect(state.currency).toBe("auto");
    expect(state.frequency).toBe("monthly");
    expect(issues.map((issue) => issue.field).sort()).toEqual(["currency", "frequency"]);
  });
});

describe("toInput", () => {
  it("counts empty years, months and extra as 0 and empty required fields as not a number", () => {
    const draft = { ...toDraft(codec.defaults), years: null, months: null, extraPayment: null };
    expect(toInput(draft, "USD", DAY)).toMatchObject({ termMonths: 0, extraPayment: 0 });
    const missing = toInput({ ...draft, principal: null, annualRate: null }, "USD", DAY);
    expect(Number.isNaN(missing.principal)).toBe(true);
    expect(Number.isNaN(missing.annualRate)).toBe(true);
  });

  it("turns years and months into one term", () => {
    const draft = { ...toDraft(codec.defaults), years: 2, months: 3 };
    expect(toInput(draft, "USD", DAY).termMonths).toBe(27);
  });
});

describe("shareState", () => {
  it("keeps auto and an empty fragment for the defaults", () => {
    expect(codec.encode(shareState(toDraft(codec.defaults), "de-DE"))).toBe("");
  });

  it("writes the currency the sender sees once anything else changed", () => {
    const draft = { ...toDraft(codec.defaults), principal: 5000 };
    expect(shareState(draft, "de-DE").currency).toBe("EUR");
    expect(shareState({ ...draft, currency: "JPY" }, "de-DE").currency).toBe("JPY");
  });

  it("writes empty years, months and extra as 0", () => {
    const draft = { ...toDraft(codec.defaults), months: null, extraPayment: null, years: 3 };
    expect(shareState(draft, "en-US")).toMatchObject({ months: 0, extraPayment: 0, years: 3 });
  });
});

describe("shownCurrency", () => {
  it("uses the locale for auto, any listed region and any code", () => {
    expect(shownCurrency("auto", "en-US")).toBe("USD");
    expect(shownCurrency("auto", "ar-SA")).toBe("SAR");
    expect(shownCurrency("auto", "sw-TZ")).toBe("USD");
    expect(shownCurrency("XCG", "en-US")).toBe("XCG");
  });
});

describe("issues", () => {
  const draft = toDraft(codec.defaults);
  const issue = (patch: Partial<ReturnType<typeof toInput>>) => {
    const found = validateLoan({ ...toInput(draft, "USD", DAY), ...patch })[0];
    if (!found) throw new Error("no issue");
    return found;
  };

  it("shows a term problem on the years field", () => {
    const found = issue({ termMonths: 1201 });
    expect(issueField(found)).toBe("years");
    expect(issueMessage(found, "en", plain)).toBe("Enter a term from 1 month to 100 years.");
  });

  it("writes a message for every kind of issue", () => {
    expect(issueMessage(issue({ principal: 0 }), "en", plain)).toBe(
      "Enter a number from 0.01 to 10,000,000,000.",
    );
    expect(issueMessage(issue({ annualRate: 1.2345 }), "en", plain)).toBe(
      "Use at most 3 decimal places.",
    );
    expect(issueMessage(issue({ annualRate: Number.NaN }), "en", plain)).toBe("Enter a number.");
    expect(issueMessage(issue({ firstPaymentDate: "2026-02-30" }), "en", plain)).toBe(
      "Enter a real date, or leave it empty.",
    );
    expect(issueMessage(issue({ currency: "ANG" }), "en", plain)).toBe(
      "Choose one of the options.",
    );
    expect(issueField(issue({ firstPaymentDate: "x" }))).toBe("firstPaymentDate");
  });
});
