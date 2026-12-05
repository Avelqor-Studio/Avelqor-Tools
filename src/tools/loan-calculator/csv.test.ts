import { describe, expect, it } from "vitest";
import { calculateLoan } from "../../lib/finance";
import { CSV_COLUMNS, CSV_COLUMNS_NO_EXTRA, loanCsv } from "./csv";

const headers = {
  period: "No.",
  date: "Date",
  payment: "Payment (USD)",
  principal: "Principal (USD)",
  interest: "Interest (USD)",
  extra: "Extra (USD)",
  balance: "Balance (USD)",
};

describe("loanCsv", () => {
  const result = calculateLoan({
    principal: 1000,
    annualRate: 12,
    termMonths: 3,
    frequency: "monthly",
    currency: "USD",
    extraPayment: 0,
    firstPaymentDate: "2026-01-31",
  });

  it("writes a header row and one row per payment, CRLF throughout", () => {
    // 1000 at 1 % a month over 3 months: payment 340.022… rounded up to 340.03; interest 10.00,
    // 6.70, 3.37; the last payment clears the 336.64 left (hand-worked).
    expect(loanCsv(result.schedule, headers, 2)).toBe(
      [
        "No.,Date,Payment (USD),Principal (USD),Interest (USD),Extra (USD),Balance (USD)",
        "1,2026-01-31,340.03,330.03,10.00,0.00,669.97",
        "2,2026-02-28,340.03,333.33,6.70,0.00,336.64",
        "3,2026-03-31,340.01,336.64,3.37,0.00,0.00",
        "",
      ].join("\r\n"),
    );
  });

  it("lists the columns in file order and writes no currency symbols", () => {
    expect(CSV_COLUMNS).toEqual(Object.keys(headers));
    expect(loanCsv(result.schedule, headers, 2)).not.toMatch(/[$€£]/);
  });

  it("writes only the chosen columns, in their order", () => {
    expect(CSV_COLUMNS_NO_EXTRA).toEqual([
      "period",
      "date",
      "payment",
      "principal",
      "interest",
      "balance",
    ]);
    const lines = loanCsv(result.schedule, headers, 2, CSV_COLUMNS_NO_EXTRA).split("\r\n");
    expect(lines.slice(0, 2)).toEqual([
      "No.,Date,Payment (USD),Principal (USD),Interest (USD),Balance (USD)",
      "1,2026-01-31,340.03,330.03,10.00,669.97",
    ]);
  });

  it("rounds to the currency's minor unit and quotes a header with a comma", () => {
    const yen = calculateLoan({
      principal: 100_000,
      annualRate: 3,
      termMonths: 12,
      frequency: "monthly",
      currency: "JPY",
      extraPayment: 0,
      firstPaymentDate: "2026-01-01",
    });
    const csv = loanCsv(yen.schedule, { ...headers, payment: "Pay, JPY" }, 0);
    const [head, first] = csv.split("\r\n");
    expect(head).toContain('"Pay, JPY"');
    expect(first).toMatch(/^1,2026-01-01,\d+,\d+,\d+,0,\d+$/);
  });

  it("has every payment of a long schedule", () => {
    const long = calculateLoan({
      principal: 50_000,
      annualRate: 4,
      termMonths: 1200,
      frequency: "weekly",
      currency: "USD",
      extraPayment: 0,
      firstPaymentDate: "2026-01-01",
    });
    expect(loanCsv(long.schedule, headers, 2).split("\r\n")).toHaveLength(long.schedule.length + 2);
  });
});
