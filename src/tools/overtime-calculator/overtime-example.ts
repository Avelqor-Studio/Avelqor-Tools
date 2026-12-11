import { CURRENCY_CODES, toMinor } from "../../lib/finance/currency";
import { calculateOvertime, type OvertimeResult } from "../../lib/time/overtime";
import { exampleReader } from "../loan-calculator/example-inputs";
import type { ToolExample } from "../types";

// The overtime page's worked example: the page shows the figures of the frontmatter `example`, so
// no number in the copy is typed by hand. `result.*` is `hours` at the hourly `rate`;
// `result.salary.*` a weekly `salary` for `salaryHours` (the Department of Labor's example);
// `result.bonus.*` `bonusHours` at `bonusRate` with `bonus` of other pay; all with the same
// threshold and multiplier.

const KEYS = [
  "rate",
  "hours",
  "threshold",
  "multiplier",
  "currency",
  "salary",
  "salaryHours",
  "bonusRate",
  "bonusHours",
  "bonus",
] as const;

// Written in the example's own `currency` input; USD stands in here.
const money: Intl.NumberFormatOptions = { style: "currency", currency: "USD" };

const figures = (result: OvertimeResult) => ({ ...result });

export const overtimeExample: ToolExample = {
  compute: (inputs) => {
    const read = exampleReader(inputs, KEYS, "overtime calculator", CURRENCY_CODES);
    const rule = {
      threshold: read.number("threshold"),
      multiplier: read.number("multiplier"),
      currency: read.currency(),
    };
    const week = calculateOvertime({
      ...rule,
      rate: read.number("rate"),
      salary: 0,
      otherPay: 0,
      hours: read.number("hours"),
    });
    if (week.overtimeHours === 0)
      throw new Error("overtime calculator: the example needs overtime");
    // The page says the regular hours at the rate plus the overtime hours at the overtime rate give
    // the same total: check it in minor units × hundredths of an hour, exact integers.
    const { currency } = rule;
    const products =
      toMinor(read.number("rate"), currency) * Math.round(week.regularHours * 100) +
      toMinor(week.overtimeRate, currency) * Math.round(week.overtimeHours * 100);
    if (products !== toMinor(week.total, currency) * 100)
      throw new Error("overtime calculator: the example's two products must equal the total");
    return {
      ...figures(week),
      salary: figures(
        calculateOvertime({
          ...rule,
          rate: 0,
          salary: read.number("salary"),
          otherPay: 0,
          hours: read.number("salaryHours"),
        }),
      ),
      bonus: figures(
        calculateOvertime({
          ...rule,
          rate: read.number("bonusRate"),
          salary: 0,
          otherPay: read.number("bonus"),
          hours: read.number("bonusHours"),
        }),
      ),
    };
  },
  formats: Object.fromEntries(
    [
      "example.rate",
      "example.salary",
      "example.bonusRate",
      "example.bonus",
      ...["result", "result.salary", "result.bonus"].flatMap((path) =>
        ["straightTime", "premium", "total", "regularRate", "overtimeRate"].map(
          (key) => `${path}.${key}`,
        ),
      ),
    ].map((key) => [key, money]),
  ),
};
