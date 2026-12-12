import {
  type Currency,
  integerWords,
  type LetterCase,
  MAX_DECIMALS,
  MAX_INTEGER_DIGITS,
} from "../../lib/text/number-words";
import type { ExampleInputs, ToolExample } from "../types";
import { defaultDraft, evaluate, type Style, type WordsDraft } from "./words-tool";

// The worked example: the build writes out each number in the frontmatter `example` with the same
// engine and wording as the island, so no words on the page are typed by hand. Each key is a
// number written as the island reads it ("1234.56"); `result.<key>.*` holds it in every style it
// can take (VARIANTS), `read` as it was read and grouped. A style the number cannot take (a
// negative amount of money, fractions of a cent) is left out, so a page that asks for it shows
// the placeholder and fails the content check. `result.limits.*` holds the field's limits and
// `result.scales.<thousand…quintillion>.*` the names of large numbers. Build time only.

type Variant = {
  readonly style: Style;
  readonly currency?: Currency;
  readonly and?: boolean;
  readonly only?: boolean;
  readonly letterCase?: LetterCase;
};

const VARIANTS: Readonly<Record<string, Variant>> = {
  words: { style: "words" },
  british: { style: "words", and: true },
  currency: { style: "currency", currency: "USD" },
  sentence: { style: "currency", currency: "USD", letterCase: "sentence" },
  title: { style: "currency", currency: "USD", letterCase: "title" },
  upper: { style: "currency", currency: "USD", letterCase: "upper" },
  gbp: { style: "currency", currency: "GBP" },
  gbpOnly: { style: "currency", currency: "GBP", only: true, letterCase: "sentence" },
  eur: { style: "currency", currency: "EUR" },
  // Checks are usually written in sentence case.
  check: { style: "check", letterCase: "sentence" },
};

const SCALE_NAMES = ["thousand", "million", "billion", "trillion", "quadrillion", "quintillion"];

const integer = new Intl.NumberFormat("en", { numberingSystem: "latn" });

export const example: ToolExample = {
  compute: (inputs: ExampleInputs) => {
    const out: Record<string, Record<string, string | Record<string, string>>> = {};
    for (const [key, number] of Object.entries(inputs)) {
      if (typeof number !== "string") {
        throw new Error(`example input "${key}" must be a number written as a string`);
      }
      const written: Record<string, string> = {};
      for (const [name, variant] of Object.entries(VARIANTS)) {
        const draft: WordsDraft = { ...defaultDraft(), ...variant, number };
        const outcome = evaluate(draft, "en");
        if (outcome.ok) {
          written[name] = outcome.view.words;
          written["read"] = outcome.view.read;
        } else if (name === "words") {
          throw new Error(
            `example input "${key}" is not a number the page can write: ${outcome.error}`,
          );
        }
      }
      out[key] = written;
    }
    const scales: Record<string, Record<string, string>> = {};
    SCALE_NAMES.forEach((name, i) => {
      const zeros = (i + 1) * 3;
      const digits = `1${"0".repeat(zeros)}`;
      const words = integerWords(digits, { and: false });
      if (words !== `one ${name}`) throw new Error(`10^${zeros} is "${words}", not "one ${name}"`);
      scales[name] = {
        name,
        zeros: String(zeros),
        number: digits.replace(/\B(?=(?:\d{3})+$)/gu, ","),
      };
    });
    out["scales"] = scales;
    out["limits"] = {
      digits: integer.format(MAX_INTEGER_DIGITS),
      decimals: integer.format(MAX_DECIMALS),
      // "The largest number starts nine hundred ninety-nine quintillion".
      largest: integerWords(`999${"0".repeat(MAX_INTEGER_DIGITS - 3)}`, { and: false }),
    };
    return out;
  },
};
