import { describe, expect, it } from "vitest";
import { ROUNDING_STEPS } from "../../lib/time/timecard";
import {
  codec,
  ROUNDING_VALUES,
  readFragment,
  type TimeCardDraft,
  type TimeCardFormats,
  timeCardEvaluator,
  toInput,
} from "./timecard-tool";

const usd = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" });
const format: TimeCardFormats = {
  money: usd.format,
  number: new Intl.NumberFormat("en-US").format,
  hours: new Intl.NumberFormat("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })
    .format,
};
const context = { currency: "USD", locale: "en", format } as const;
const defaults = (): TimeCardDraft => ({ ...codec.defaults }) as TimeCardDraft;

describe("time card page state", () => {
  it("offers every rounding step of the model", () => {
    expect(ROUNDING_VALUES).toEqual(ROUNDING_STEPS.map(String));
  });

  it("defaults to the worked example: Monday to Friday 08:00 to 17:00 less 30 minutes", () => {
    const input = toInput(defaults(), "USD");
    expect(input.days.slice(0, 5)).toEqual(
      Array(5).fill({ start: 480, end: 1020, breakMinutes: 30 }),
    );
    expect(input.days.slice(5)).toEqual(Array(2).fill({ start: null, end: null, breakMinutes: 0 }));
    expect(input).toMatchObject({ rounding: 0, threshold: 40, multiplier: 1.5, rate: 20 });
  });

  it("leaves pay out for an empty or zero rate", () => {
    expect(toInput({ ...defaults(), rate: null }, "USD").rate).toBeNull();
    expect(toInput({ ...defaults(), rate: 0 }, "USD").rate).toBeNull();
  });

  it("works out the default week's hours and pay", () => {
    const outcome = timeCardEvaluator()(defaults(), context);
    if (!outcome.ok) throw new Error("expected results");
    const values = Object.fromEntries(outcome.items.map((item) => [item.key, item.value]));
    expect(values).toEqual({
      total: "42 h 30 min",
      regular: "40 h 0 min",
      overtime: "2 h 30 min",
      regularPay: "$800.00",
      overtimePay: "$75.00",
      totalPay: "$875.00",
    });
    expect(outcome.items.find((item) => item.key === "overtimePay")?.note).toBe(
      "At $30.00 an hour.",
    );
    expect(outcome.rows[0]).toEqual({
      day: 0,
      label: "Monday",
      hours: "8 h 30 min",
      decimal: "8.50",
    });
    expect(outcome.rows[6]).toEqual({ day: 6, label: "Sunday", hours: "Off", decimal: "" });
    expect(outcome.total).toEqual({ hours: "42 h 30 min", decimal: "42.50" });
  });

  it("reports each invalid field by its draft key, with no results", () => {
    const outcome = timeCardEvaluator()(
      { ...defaults(), end0: "", break1: 600, multiplier: 4, threshold: null },
      context,
    );
    if (outcome.ok) throw new Error("expected errors");
    expect(Object.fromEntries(outcome.errors)).toEqual({
      end0: "Enter both a start and an end time, or leave both empty.",
      break1: "The break must be shorter than the time between start and end.",
      multiplier: "Enter a number from 1 to 3.",
      threshold: "Enter a number.",
    });
  });

  it("writes every input into a link once anything changed, and nothing for the defaults", () => {
    expect(codec.encode(codec.defaults)).toBe("");
    const hash = codec.encode({ ...codec.defaults, start5: "09:00", end5: "13:00" });
    const params = Object.fromEntries(new URLSearchParams(hash.replace(/^#/, "")));
    expect(params).toMatchObject({ s0: "08:00", e4: "17:00", b0: "30", s5: "09:00", s6: "" });
    expect(params).toMatchObject({ r: "20", h: "40", x: "1.5" });
    // A choice is written once it differs from its default (no rounding).
    expect(params).not.toHaveProperty("n");
    const read = readFragment(hash);
    expect(read.invalid).toBe(false);
    expect(read.state["end5"]).toBe("13:00");
  });

  it("replaces a time from a link that is not a time, and reports the link", () => {
    const read = readFragment("#v=1&s0=8am&e1=24:00&s5=09:30&e5=10:00");
    expect(read.invalid).toBe(true);
    expect(read.state["start0"]).toBe("08:00");
    expect(read.state["end1"]).toBe("17:00");
    expect(read.state["start5"]).toBe("09:30");
  });
});
