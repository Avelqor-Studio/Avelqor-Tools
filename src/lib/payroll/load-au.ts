// Loads the Australian take-home pay model and rules on demand, as load.ts does for the UK: import
// it only from code that runs after the page has loaded, or on the server. A file of its own, so
// each country's island reaches only its own model's chunk.
import type { AuTakeHomeInput, AuTakeHomeResult } from "./au-input";

export type AuCalculate = (input: AuTakeHomeInput) => AuTakeHomeResult;

export async function loadAuTakeHome(): Promise<AuCalculate> {
  const module = await import("./au-loaded");
  return module.calculate;
}
