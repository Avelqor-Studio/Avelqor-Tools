// Reads a worked example's frontmatter inputs for the mortgage, car loan and personal loan pages
//: every key must be one the tool takes, and a missing or mistyped value throws,
// naming the key, so a broken example fails the build instead of printing a wrong figure.
import type { ExampleInputs } from "../types";

export interface ExampleReader<K extends string> {
  /** A number, or `fallback` when the key is absent and a fallback is given. */
  number(key: K, fallback?: number): number;
  text(key: K): string;
  choice<const T extends string>(key: K, values: readonly T[]): T;
  /**
   * The `currency` input: the one currency the page formats the example in, or, where the reader
   * was given a list, any code of that list (amounts are then written in the example's own
   * currency, exampleResolver).
   */
  currency(): string;
}

export function exampleReader<K extends string>(
  inputs: ExampleInputs,
  keys: readonly K[],
  tool: string,
  currency: string | readonly string[],
): ExampleReader<K> {
  for (const key of Object.keys(inputs)) {
    if (!(keys as readonly string[]).includes(key)) {
      throw new Error(`example input "${key}" is not a ${tool} input`);
    }
  }
  const text = (key: K): string => {
    const value = inputs[key];
    if (typeof value !== "string") throw new Error(`example input "${key}" must be text`);
    return value;
  };
  return {
    number(key, fallback) {
      const value = inputs[key] ?? fallback;
      if (typeof value !== "number") throw new Error(`example input "${key}" must be a number`);
      return value;
    },
    text,
    choice(key, values) {
      const value = text(key);
      if (!(values as readonly string[]).includes(value)) {
        throw new Error(`example input "${key}" must be one of ${values.join(", ")}`);
      }
      return value as (typeof values)[number];
    },
    currency() {
      const value = text("currency" as K);
      if (typeof currency === "string" && value !== currency) {
        throw new Error(`example input "currency" must be ${currency}: the page formats it so`);
      }
      if (typeof currency !== "string" && !currency.includes(value)) {
        throw new Error(
          `example input "currency" must be a supported ISO 4217 code, not "${value}"`,
        );
      }
      return value;
    },
  };
}
