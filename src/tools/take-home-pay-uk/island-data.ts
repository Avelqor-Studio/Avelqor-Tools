// Build only: what the take-home pay page passes to its island (ToolIsland.astro), read from the UK
// payroll rules on the server: the tax year, each source with the day it was read, the
// relief-at-source rate, and the result for the defaults, so the server render shows the worked
// example's figures before the model loads in the browser.
import rules from "../../data/payroll/gb.json";
import type { UkPayrollRules } from "../../data/payroll/schema";
import { payrollSources } from "../../data/payroll/sources";
import { calculate } from "../../lib/payroll/uk-loaded";
import { DEFAULTS, type TakeHomeData, type TakeHomeSource } from "./take-home-tool";

const ukRules = rules as UkPayrollRules;

/** Each source of the rules, in the rules' order, with the day it was read (its oldest row). */
export const rulesSources = (data: UkPayrollRules): TakeHomeSource[] => payrollSources(data);

export function islandData(): TakeHomeData {
  const { label, from, to } = ukRules.taxYear;
  return {
    taxYear: { label, from, to },
    sources: rulesSources(ukRules),
    reliefRate: ukRules.pension.reliefAtSourceRate.value,
    seed: { input: DEFAULTS, result: calculate(DEFAULTS) },
  };
}
