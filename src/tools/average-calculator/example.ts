import { parseList, parseNumber, parseWeight, roundTo, summarize } from "../../lib/school/average";
import type { ExampleInputs, ToolExample } from "../types";
import {
  type AverageDraft,
  defaultDraft,
  evaluate,
  formatScaled,
  type ListView,
  type WeightedView,
} from "./average-tool";

// The worked example: the build runs the frontmatter `example` through the same code as the
// island, so no figure on the page is typed by hand. Inputs: `numbers` (the list), `outlier` (the
// same list with one number far from the rest), `noMode` and `twoModes` (lists for the mode
// cases), `values` and `weights` (a weighted average, one entry per row), `freqValues` and
// `freqWeights` (the list entered as a frequency table), `decimals`. Results: `result.list.*` the
// list with its figures, also at 0 decimals (`meanWhole`, `medianWhole`); `result.outlier.*`;
// `result.noMode.*` and `result.twoModes.*`; `result.weighted.*` with `result.weighted.rows.<a…>.*`
// (value, weight, value × weight); `result.freq.*`. Input the page can't compute throws, naming the
// key. Build time only.

const text = (inputs: ExampleInputs, key: string): string => {
  const value = inputs[key];
  if (typeof value !== "string") throw new Error(`example input "${key}" must be a string`);
  return value;
};

const list = (inputs: ExampleInputs, key: string): string[] => {
  const value = inputs[key];
  if (!Array.isArray(value) || !value.every((item) => typeof item === "string")) {
    throw new Error(`example input "${key}" must be a list of strings`);
  }
  return value as string[];
};

/** A list entry's key: placeholder paths hold letters only, so 0 → a, 1 → b. */
const entryKey = (index: number): string => String.fromCharCode(97 + index);

/** "7, 4, 15 and 2": a list as a sentence names it. */
const inWords = (items: readonly string[]): string =>
  items.length < 2 ? (items[0] ?? "") : `${items.slice(0, -1).join(", ")} and ${items.at(-1)}`;

function listView(numbers: string, decimals: number, key: string): ListView {
  const outcome = evaluate({ ...defaultDraft(), mode: "list", numbers, decimals }, "en");
  if (!outcome.ok || outcome.view.kind !== "list") {
    const reason = outcome.ok ? "" : (outcome.numbers ?? outcome.error ?? "");
    throw new Error(`example input "${key}" is not a list the page can compute: ${reason}`);
  }
  return outcome.view;
}

function weightedView(draft: AverageDraft, key: string): WeightedView {
  const outcome = evaluate(draft, "en");
  if (!outcome.ok || outcome.view.kind !== "weighted") {
    const reasons = outcome.ok
      ? []
      : [outcome.error, ...[...outcome.rows.values()].map((r) => r.message)];
    throw new Error(`example input "${key}" is not one the page can compute: ${reasons.join(" ")}`);
  }
  return outcome.view;
}

/** Same-length lists, or a throw naming them. */
function pairs(inputs: ExampleInputs, valuesKey: string, weightsKey: string): string[][] {
  const values = list(inputs, valuesKey);
  const weights = list(inputs, weightsKey);
  if (values.length !== weights.length) {
    throw new Error(`example inputs ${valuesKey} and ${weightsKey} must be the same length`);
  }
  return values.map((value, i) => [value, weights[i] ?? ""]);
}

/** A number in millionths, or a throw naming its input. */
function millionthsOf(value: string, key: string, weight = false): bigint {
  const parsed = weight ? parseWeight(value) : parseNumber(value);
  if (parsed.kind !== "ok")
    throw new Error(`example input "${key}" holds "${value}", not a number`);
  return parsed.value;
}

export const example: ToolExample = {
  compute: (inputs: ExampleInputs) => {
    const decimals = Number(text(inputs, "decimals"));
    if (!Number.isInteger(decimals) || decimals < 0 || decimals > 6) {
      throw new Error('example input "decimals" must be 0 to 6');
    }
    const numbers = text(inputs, "numbers");
    const main = listView(numbers, decimals, "numbers");
    const whole = listView(numbers, 0, "numbers");
    // The page explains the median of an even count with this list.
    if (main.middle.length !== 2) throw new Error('example input "numbers" needs an even count');
    const typed = parseList(numbers).values.map((value) => formatScaled(value, 6, "en", false));
    const outlier = listView(text(inputs, "outlier"), decimals, "outlier");
    const noModeText = text(inputs, "noMode");
    const noMode = listView(noModeText, decimals, "noMode");
    if (noMode.mode !== null) throw new Error('example input "noMode" has a mode');
    const twoModesText = text(inputs, "twoModes");
    const twoModes = listView(twoModesText, decimals, "twoModes");
    const modes = summarize(parseList(twoModesText).values)?.modes ?? [];
    if (modes.length !== 2) throw new Error('example input "twoModes" needs exactly two modes');

    const rows = pairs(inputs, "values", "weights");
    const draft: AverageDraft = {
      ...defaultDraft(),
      mode: "weighted",
      decimals,
      rows: rows.map(([value = "", weight = ""]) => ({ value, weight })),
    };
    const weighted = weightedView(draft, "values");
    // Prices keep their cents: "3.20", "41.40".
    const money = (value: bigint, scale: number) =>
      formatScaled(roundTo({ n: value, d: 10n ** BigInt(scale) }, 2), 2, "en", true, true);
    let products = 0n;
    let valueSum = 0n;
    const tableRows = Object.fromEntries(
      rows.map(([value = "", weight = ""], i) => {
        const v = millionthsOf(value, "values");
        const w = millionthsOf(weight, "weights", true);
        products += v * w;
        valueSum += v;
        return [
          entryKey(i),
          {
            value: money(v, 6),
            weight: formatScaled(w, 6, "en"),
            product: money(v * w, 12),
          },
        ];
      }),
    );
    const plainMean = roundTo({ n: valueSum, d: BigInt(rows.length) * 1_000_000n }, decimals);

    const freq = weightedView(
      {
        ...draft,
        rows: pairs(inputs, "freqValues", "freqWeights").map(([value = "", weight = ""]) => ({
          value,
          weight,
        })),
      },
      "freqValues",
    );

    return {
      list: {
        text: inWords(typed),
        typed: typed.join(", "),
        count: main.count,
        sum: main.sum,
        mean: main.mean,
        median: main.median,
        mode: main.mode,
        modeCount: main.modeCount,
        range: main.range,
        min: main.min,
        max: main.max,
        sorted: main.sorted,
        middleA: main.middle[0],
        middleB: main.middle[1],
        decimals: String(decimals),
        meanWhole: whole.mean,
        medianWhole: whole.median,
      },
      outlier: {
        sum: outlier.sum,
        count: outlier.count,
        mean: outlier.mean,
        median: outlier.median,
        range: outlier.range,
        max: outlier.max,
      },
      noMode: { text: inWords(noModeText.split(/[\s,]+/u).filter(Boolean)) },
      twoModes: {
        text: inWords(twoModesText.split(/[\s,]+/u).filter(Boolean)),
        typed: twoModesText
          .split(/[\s,]+/u)
          .filter(Boolean)
          .join(", "),
        modes: inWords(modes.map((value) => formatScaled(value, 6, "en", false))),
        sum: twoModes.sum,
        count: twoModes.count,
        mean: twoModes.mean,
        median: twoModes.median,
      },
      weighted: {
        rows: tableRows,
        count: weighted.count,
        products: money(products, 12),
        totalWeight: weighted.totalWeight,
        average: weighted.average,
        valueSum: money(valueSum, 6),
        mean: formatScaled(plainMean, decimals, "en", true, true),
      },
      freq: { average: freq.average, totalWeight: freq.totalWeight },
    };
  },
};
