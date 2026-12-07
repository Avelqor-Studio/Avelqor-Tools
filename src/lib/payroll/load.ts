// Loads a country's take-home pay model and rules on demand. Import it only from code that runs
// after the page has loaded, or on the server: the dynamic import keeps the rules and the model in a
// chunk of their own, out of every page's initial JS. One loader per country.
import type { UkTakeHomeInput, UkTakeHomeResult } from "./uk-input";

export type UkCalculate = (input: UkTakeHomeInput) => UkTakeHomeResult;

export async function loadUkTakeHome(): Promise<UkCalculate> {
  const module = await import("./uk-loaded");
  return module.calculate;
}
