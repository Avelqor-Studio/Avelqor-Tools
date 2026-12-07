// The UK take-home pay model with its rules, as one module: the island loads it with a dynamic
// import (load.ts) after hydration, so neither the rules nor the model is in the page's initial JS.
import rules from "../../data/payroll/gb.json";
import type { UkPayrollRules } from "../../data/payroll/schema";
import { calculateUkTakeHome } from "./uk";
import type { UkTakeHomeInput, UkTakeHomeResult } from "./uk-input";

const ukRules = rules as UkPayrollRules;

export const calculate = (input: UkTakeHomeInput): UkTakeHomeResult =>
  calculateUkTakeHome(ukRules, input);
