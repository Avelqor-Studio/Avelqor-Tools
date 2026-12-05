import { describe, expect, it } from "vitest";
import type { ShellDraft, ShellFormats } from "../break-even-calculator/amounts-tool";
import { codec, DEFAULTS, roiConfig, STATE_KEYS } from "./roi-tool";
import tool from "./tool";

// The ROI page's mapping from the fields to the model: the result items, the hidden
// annualized ROI and its notes, the loss sentence, the wording of each error and the share link.

const format: ShellFormats = {
  money: (value) => `€${value.toFixed(2)}`,
  percent: (value) => `${Number(value.toFixed(3))}%`,
  number: (value) => value.toLocaleString("en-US"),
};

function run(draft: Partial<ShellDraft>) {
  const config = roiConfig();
  const full = { ...config.codec.defaults, ...draft } as ShellDraft;
  return config.evaluate(full, { currency: "EUR", locale: "en", format });
}

function items(draft: Partial<ShellDraft>) {
  const outcome = run(draft);
  if (!outcome.ok) throw new Error("expected results");
  return Object.fromEntries(outcome.items.map((item) => [item.key, item]));
}

describe("ROI page", () => {
  it("opens on its worked example with the ROI as the headline", () => {
    const shown = items({});
    expect(shown["roi"]).toMatchObject({ label: "ROI", value: "35%", primary: true });
    expect(shown["gain"]).toMatchObject({ label: "Gain", value: "€3500.00" });
    expect(shown["annual"]).toMatchObject({ label: "Annualized ROI", value: "10.52%" });
  });

  it("hides the annualized ROI under 12 months, and says why", () => {
    expect(items({ years: 0, months: 11 })["annual"]).toMatchObject({
      value: "Not shown",
      note: "Shown for 12 months or more. A yearly rate from a shorter period assumes the same return repeats all year, so it can look much larger or smaller than a full year would be.",
    });
    expect(items({ years: 1, months: 0 })["annual"]).toMatchObject({ value: "35%" });
    expect(items({ years: null, months: null })["annual"]).toMatchObject({
      value: "Not shown",
      note: "Enter how long you held the investment to see the yearly rate.",
    });
  });

  it("labels a loss and says so above the figures", () => {
    const outcome = run({ returned: 8000 });
    expect(outcome.ok && outcome.message).toBe(
      "You got back less than you put in, so this investment made a loss.",
    );
    expect(items({ returned: 8000 })["gain"]).toMatchObject({ label: "Loss", value: "€2000.00" });
    expect(items({ returned: 0 })["roi"]?.value).toBe("-100%");
    const even = run({ returned: 10_000 });
    expect(even.ok && even.message).toBe("You got back what you put in: no gain and no loss.");
  });

  it("words each error on its field", () => {
    const errors = (draft: Partial<ShellDraft>) => {
      const outcome = run(draft);
      return outcome.ok ? new Map() : outcome.errors;
    };
    expect(errors({ invested: 0 }).get("invested")).toBe(
      "Enter an amount above 0. ROI is not defined when nothing was invested.",
    );
    expect(errors({ returned: null }).get("returned")).toBe("Enter a number.");
    expect(errors({ years: 2.5 }).get("years")).toBe("Enter a whole number from 0 to 100.");
    expect(errors({ months: 12 }).get("months")).toBe("Enter a whole number from 0 to 11.");
    expect(errors({ invested: 10.555 }).get("invested")).toBe("Use at most 2 decimal places.");
  });
});

describe("ROI share link", () => {
  it("keeps the default state an empty fragment", () => {
    expect(codec.encode(codec.defaults)).toBe("");
  });

  it("carries every input once anything differs, the extra months only when set", () => {
    const changed = { ...codec.defaults, returned: 9000, currency: "JPY" as const };
    expect(codec.encode(changed)).toBe("v=1&c=JPY&i=10000&r=9000&y=3");
    const months = { ...changed, years: 0, months: 6, invested: 1.234 };
    expect(codec.encode(months)).toBe("v=1&c=JPY&i=1.234&m=6&r=9000&y=0");
    expect(codec.decode(`#${codec.encode(months)}`)).toEqual({ state: months, issues: [] });
  });

  it("uses the fragment keys the registry knows", () => {
    expect(tool.stateKeys).toBe(STATE_KEYS);
    expect(codec.defaults).toMatchObject(DEFAULTS);
  });
});

describe("ROI worked example", () => {
  it("computes the page's figures from the frontmatter inputs", () => {
    const result = tool.example.compute({
      invested: 10_000,
      returned: 13_500,
      years: 3,
      months: 0,
      currency: "EUR",
      otherReturned: 12_000,
      otherYears: 1,
      lossReturned: 8000,
    });
    // 0.8^(1/3) − 1 = −7.1698…% → −7.17 % (Python decimal).
    expect(result).toMatchObject({
      roi: 35,
      annual: 10.52,
      other: { roi: 20, annual: 20 },
      loss: { roi: -20, annual: -7.17 },
    });
  });

  it("takes any of the calculator's currencies, as each locale's page sets its own", () => {
    const example = {
      invested: 10_000,
      returned: 13_500,
      years: 3,
      otherReturned: 12_000,
      otherYears: 1,
      lossReturned: 8000,
    };
    expect(tool.example.compute({ ...example, currency: "SAR" })).toMatchObject({ roi: 35 });
    expect(() => tool.example.compute({ ...example, currency: "XYZ" })).toThrow(
      /supported ISO 4217 code/,
    );
  });
});
