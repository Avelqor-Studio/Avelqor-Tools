// Build only: what the Australian take-home pay page passes to its island (ToolIsland.astro), read
// from the Australian payroll rules on the server: the income year, each source with the day it
// was read, the figures the result's notes quote, and the result for the defaults, so the server
// render shows the worked example's figures before the model loads in the browser.
import rules from "../../data/payroll/au.json";
import type { AuPayrollRules } from "../../data/payroll/au-schema";
import { payrollSources } from "../../data/payroll/sources";
import { calculate } from "../../lib/payroll/au-loaded";
import { DEFAULTS, type TakeHomeData } from "./take-home-tool";

const auRules = rules as AuPayrollRules;

export function islandData(): TakeHomeData {
  const { label, from, to } = auRules.taxYear;
  const { medicareLevy, superGuarantee, salarySacrifice } = auRules;
  return {
    incomeYear: { label, from, to },
    sources: payrollSources(auRules),
    superRate: superGuarantee.rate.value,
    medicareRate: medicareLevy.rate.value,
    maximumContributionBase: Number(superGuarantee.maximumContributionBase.value),
    concessionalCap: Number(salarySacrifice.concessionalCap.value),
    medicareNoLevyUpTo: Number(medicareLevy.withholdingNoLevyUpTo.value),
    medicareReducedBelow: Number(medicareLevy.withholdingReducedBelow.value),
    seed: { input: DEFAULTS, result: calculate(DEFAULTS) },
  };
}
