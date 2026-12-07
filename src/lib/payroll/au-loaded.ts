// The Australian take-home pay model with its rules, as one module: the island loads it with a
// dynamic import (load-au.ts) after hydration, so neither the rules nor the model is in the page's
// initial JS.
import rules from "../../data/payroll/au.json";
import type { AuPayrollRules } from "../../data/payroll/au-schema";
import { calculateAuTakeHome } from "./au";
import type { AuTakeHomeInput, AuTakeHomeResult } from "./au-input";

const auRules = rules as AuPayrollRules;

export const calculate = (input: AuTakeHomeInput): AuTakeHomeResult =>
  calculateAuTakeHome(auRules, input);
