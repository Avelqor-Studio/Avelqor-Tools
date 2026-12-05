import { describe, expect, it } from "vitest";
import { lastResult } from "./growth-tool";

describe("lastResult", () => {
  it("runs the model once for the same input and again when the input changes", () => {
    let runs = 0;
    const calculate = lastResult((input: { readonly a: number; readonly c: string }) => {
      runs++;
      return { total: input.a * 2 };
    });
    const first = calculate({ a: 1, c: "USD" });
    // A new object with the same values, as the shell passes after a locale switch.
    expect(calculate({ a: 1, c: "USD" })).toBe(first);
    expect(runs).toBe(1);
    expect(calculate({ a: 2, c: "USD" })).toEqual({ total: 4 });
    expect(calculate({ a: 2, c: "KWD" })).toEqual({ total: 4 });
    expect(runs).toBe(3);
  });
});
