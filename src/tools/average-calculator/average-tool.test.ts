import { describe, expect, it } from "vitest";
import {
  type AverageDraft,
  codec,
  defaultDraft,
  evaluate,
  formatScaled,
  type ListView,
  MAX_MODES,
  MAX_SORTED,
  MAX_TEXT,
  readFragment,
  resultText,
  toState,
  type WeightedView,
} from "./average-tool";
import { example } from "./example";

const list = (numbers: string, decimals = 2): ListView => {
  const outcome = evaluate({ ...defaultDraft(), numbers, decimals }, "en");
  if (!outcome.ok || outcome.view.kind !== "list") throw new Error("no list result");
  return outcome.view;
};

const weighted = (rows: [string, string][], decimals = 2) =>
  evaluate(
    {
      ...defaultDraft(),
      mode: "weighted",
      decimals,
      rows: rows.map(([value, weight]) => ({ value, weight })),
    },
    "en",
  );

const weightedView = (rows: [string, string][], decimals = 2): WeightedView => {
  const outcome = weighted(rows, decimals);
  if (!outcome.ok || outcome.view.kind !== "weighted") throw new Error("no weighted result");
  return outcome.view;
};

describe("the default list", () => {
  it("shows every figure of 7, 4, 15, 2, 9, 4", () => {
    // Sorted 2 4 4 7 9 15; 41 ÷ 6 = 6.833…; (4 + 7) ÷ 2 = 5.5.
    expect(list(defaultDraft().numbers)).toEqual({
      kind: "list",
      count: "6",
      sum: "41",
      mean: "6.83",
      meanRounded: true,
      median: "5.5",
      middle: ["4", "7"],
      mode: "4",
      modes: 1,
      modeCount: "2",
      range: "13",
      min: "2",
      max: "15",
      sorted: "2, 4, 4, 7, 9, 15",
      digitComma: false,
    });
  });

  it("rounds the mean and the median to the decimal places chosen", () => {
    expect(list("7, 4, 15, 2, 9, 4", 0)).toMatchObject({ mean: "7", median: "6" });
    expect(list("7, 4, 15, 2, 9, 4", 4)).toMatchObject({ mean: "6.8333", median: "5.5" });
    expect(list("1, 2", 0)).toMatchObject({ mean: "2", meanRounded: true });
    expect(list("2, 4", 0)).toMatchObject({ mean: "3", meanRounded: false });
    // Half away from zero below zero too: −2.5 → −3.
    expect(list("-2, -3", 0)).toMatchObject({ mean: "-3", median: "-3", range: "1" });
  });
});

describe("lists", () => {
  it("groups thousands in figures but not in the sorted list", () => {
    const view = list("1250.5 -3000 12000");
    expect(view).toMatchObject({ sum: "10,250.5", min: "-3,000", max: "12,000", range: "15,000" });
    expect(view.sorted).toBe("-3000, 1250.5, 12000");
  });

  it("names every mode, up to ten, then counts the rest", () => {
    expect(list("1, 2, 2, 3, 3")).toMatchObject({ mode: "2, 3", modes: 2, modeCount: "2" });
    expect(list("3, 5, 8")).toMatchObject({ mode: null, modes: 0, modeCount: "1" });
    const many = Array.from({ length: MAX_MODES + 2 }, (_, i) => `${i} ${i}`).join(" ");
    expect(list(many)).toMatchObject({
      mode: "0, 1, 2, 3, 4, 5, 6, 7, 8, 9 and 2 more",
      modes: MAX_MODES + 2,
    });
  });

  it("writes out the sorted list only while it is short", () => {
    const short = Array.from({ length: MAX_SORTED }, (_, i) => String(i)).join(",");
    expect(list(short).sorted).not.toBeNull();
    expect(list(`${short},${MAX_SORTED}`).sorted).toBeNull();
  });

  it("notes a comma between digits, without refusing the list", () => {
    expect(list("1,500 2")).toMatchObject({ count: "3", digitComma: true });
    expect(list("1500, 2")).toMatchObject({ count: "2", digitComma: false });
  });

  it("names the first piece that is not a number, or asks for numbers", () => {
    const failure = (numbers: string) => {
      const outcome = evaluate({ ...defaultDraft(), numbers }, "en");
      return outcome.ok ? null : outcome.numbers;
    };
    expect(failure("4, $5, x")).toBe(
      "“$5” is not a number. Separate the numbers with commas, spaces or new lines.",
    );
    expect(failure("1 0.1234567")).toBe(
      "“0.1234567” is too long: use up to 12 digits before the point and 6 after it.",
    );
    expect(failure(" ,; \n")).toBe("Enter at least one number.");
    expect(failure("5%")).toContain("“5%” is not a number");
    expect(failure("1e3")).toContain("“1e3” is not a number");
    expect(failure(`${"1 ".repeat(MAX_TEXT / 2)}1`)).toBe(
      "The list is longer than 10,000 characters, the most the calculator takes. Remove some numbers.",
    );
    expect(failure("1 ".repeat(MAX_TEXT / 2))).toBeNull();
  });
});

describe("weighted average", () => {
  it("works out the default gas prices", () => {
    // 3.2 × 10 + 3.45 × 12 + 2.95 × 8 = 32 + 41.4 + 23.6 = 97; ÷ 30 = 3.2333…
    expect(evaluate(defaultDraft(), "en").ok).toBe(true);
    expect(weightedView(defaultDraft().rows.map((r) => [r.value, r.weight]))).toEqual({
      kind: "weighted",
      count: "3",
      average: "3.23",
      averageRounded: true,
      products: "97",
      productsRounded: false,
      totalWeight: "30",
      mean: "3.2",
    });
  });

  it("says when Σ(value × weight) is rounded", () => {
    // 0.000001 × 0.5 = 0.0000005: more than 6 decimals.
    expect(weightedView([["0.000001", "0.5"]])).toMatchObject({
      products: "0.000001",
      productsRounded: true,
    });
  });

  it("skips empty rows, takes percent weights and counts a weight of 0 as nothing", () => {
    expect(
      weightedView([
        ["80", "25%"],
        ["", ""],
        ["90", "75%"],
        ["1000", "0"],
      ]),
    ).toMatchObject({ average: "87.5", totalWeight: "100", count: "3" });
  });

  it("puts each message on its row and field", () => {
    const rows = (outcome: ReturnType<typeof weighted>) =>
      outcome.ok ? [] : [...outcome.rows].map(([i, e]) => [i, e.field, e.message]);
    expect(
      rows(
        weighted([
          ["abc", "1"],
          ["2", "-1"],
          ["3", ""],
          ["", "4"],
          ["5", "x"],
          ["1234567890123", "1"],
        ]),
      ),
    ).toEqual([
      [0, "value", "Enter the value as a number, such as 4.5 or -2."],
      [1, "weight", "Enter a weight of 0 or more."],
      [2, "weight", "Enter a weight for this value."],
      [3, "value", "Enter a value for this weight, or clear the weight."],
      [4, "weight", "Enter the weight as a number, such as 3 or 20%."],
      [5, "value", "Use up to 12 digits before the point and 6 after it."],
    ]);
  });

  it("has a message for all the rows when no row is to blame", () => {
    const error = (outcome: ReturnType<typeof weighted>) => (outcome.ok ? null : outcome.error);
    expect(error(weighted([["", ""]]))).toBe("Enter at least one value and its weight.");
    expect(error(weighted([["5", "0"]]))).toBe(
      "The weights add up to 0. Enter at least one weight above 0.",
    );
  });
});

describe("Copy result", () => {
  it("gives every figure of the list, and the weighted average with its total weight", () => {
    expect(resultText(defaultDraft(), "en")).toBe(
      "Mean: 6.83; median: 5.5; mode: 4; range: 13; count: 6; sum: 41",
    );
    expect(resultText({ ...defaultDraft(), numbers: "3 5 8" }, "en")).toContain("mode: No mode");
    expect(resultText({ ...defaultDraft(), mode: "weighted" }, "en")).toBe(
      "Weighted average: 3.23 (total weight 30)",
    );
    expect(resultText({ ...defaultDraft(), numbers: "" }, "en")).toBeNull();
  });
});

describe("the share link", () => {
  const draft: AverageDraft = {
    mode: "weighted",
    decimals: 3,
    numbers: "1, 2,\n3 & more",
    rows: [
      { value: "-2.5", weight: "50%" },
      { value: "", weight: "" },
      { value: "4", weight: "1" },
    ],
  };

  it("round-trips every input, empty values and the row count included", () => {
    const hash = codec.encode(toState(draft) as never);
    expect(hash).toContain("r=3");
    expect(readFragment(hash)).toEqual({ draft, invalid: false });
  });

  it("opens an empty list as empty, never as the example", () => {
    const hash = codec.encode(toState({ ...defaultDraft(), numbers: "" }) as never);
    expect(readFragment(hash).draft.numbers).toBe("");
  });

  it("flags a link without a row count, or with a count that hides rows", () => {
    expect(readFragment("#v=1&x=1%202")).toMatchObject({
      draft: { numbers: "1 2", rows: [{ value: "", weight: "" }] },
      invalid: true,
    });
    const hidden = readFragment("#v=1&m=weighted&r=1&a2=5&w2=1");
    expect(hidden.invalid).toBe(true);
    expect(hidden.draft.rows).toHaveLength(3);
    expect(readFragment("#v=1&r=1&m=median").invalid).toBe(true);
    expect(readFragment("#v=1&r=1&d=9").draft.decimals).toBe(6);
  });
});

describe("formatScaled", () => {
  it("writes exact decimals, with or without padding and grouping", () => {
    expect(formatScaled(8433n, 2, "en")).toBe("84.33");
    expect(formatScaled(8650n, 2, "en")).toBe("86.5");
    expect(formatScaled(8650n, 2, "en", true, true)).toBe("86.50");
    expect(formatScaled(-5n, 0, "en")).toBe("-5");
    expect(formatScaled(0n, 3, "en", true, true)).toBe("0.000");
    expect(formatScaled(1_999_999_999_999_999_998n, 6, "en")).toBe("1,999,999,999,999.999998");
    expect(formatScaled(1_234_000_000n, 6, "en", false)).toBe("1234");
  });
});

describe("the worked example", () => {
  const inputs = {
    numbers: "7, 4, 15, 2, 9, 4",
    outlier: "7, 4, 50, 2, 9, 4",
    noMode: "3, 5, 8",
    twoModes: "1, 2, 2, 3, 3",
    values: ["3.20", "3.45", "2.95"],
    weights: ["10", "12", "8"],
    freqValues: ["2", "4", "7", "9", "15"],
    freqWeights: ["1", "2", "1", "1", "1"],
    decimals: "2",
  };

  it("computes every figure the page shows", () => {
    expect(example.compute(inputs)).toEqual({
      list: {
        text: "7, 4, 15, 2, 9 and 4",
        typed: "7, 4, 15, 2, 9, 4",
        count: "6",
        sum: "41",
        mean: "6.83",
        median: "5.5",
        mode: "4",
        modeCount: "2",
        range: "13",
        min: "2",
        max: "15",
        sorted: "2, 4, 4, 7, 9, 15",
        middleA: "4",
        middleB: "7",
        decimals: "2",
        meanWhole: "7",
        medianWhole: "6",
      },
      // 76 ÷ 6 = 12.666…
      outlier: { sum: "76", count: "6", mean: "12.67", median: "5.5", range: "48", max: "50" },
      noMode: { text: "3, 5 and 8" },
      // 11 ÷ 5 = 2.2.
      twoModes: {
        text: "1, 2, 2, 3 and 3",
        typed: "1, 2, 2, 3, 3",
        modes: "2 and 3",
        sum: "11",
        count: "5",
        mean: "2.2",
        median: "2",
      },
      weighted: {
        rows: {
          a: { value: "3.20", weight: "10", product: "32.00" },
          b: { value: "3.45", weight: "12", product: "41.40" },
          c: { value: "2.95", weight: "8", product: "23.60" },
        },
        count: "3",
        products: "97.00",
        totalWeight: "30",
        average: "3.23",
        valueSum: "9.60",
        mean: "3.20",
      },
      // The same list as a frequency table: 41 ÷ 6.
      freq: { average: "6.83", totalWeight: "6" },
    });
  });

  it("names the input it can't compute", () => {
    expect(() => example.compute({ ...inputs, numbers: "1 2 x" })).toThrow(/"numbers"/);
    expect(() => example.compute({ ...inputs, numbers: "1 2 3" })).toThrow(/even count/);
    expect(() => example.compute({ ...inputs, noMode: "1 1" })).toThrow(/"noMode"/);
    expect(() => example.compute({ ...inputs, weights: ["1"] })).toThrow(/same length/);
    expect(() => example.compute({ ...inputs, decimals: "9" })).toThrow(/"decimals"/);
  });
});
