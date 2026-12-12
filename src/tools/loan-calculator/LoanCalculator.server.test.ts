import { render } from "svelte/server";
import { describe, expect, it } from "vitest";
import { localeStrings } from "../../i18n";
import ar from "../../i18n/ui.ar.json";
import LoanCalculator from "./LoanCalculator.svelte";

// The server render is the page's HTML before hydration: page locale and the locale's currency,
// like the worked example, and no date (today is only known in the browser).
describe("LoanCalculator (server render)", () => {
  const { body } = render(LoanCalculator, { props: { locale: "en" } });

  it("shows the default results", () => {
    expect(body).toMatch(/data-result="payment"[^>]*>\$386\.66</);
    expect(body).toMatch(/data-result="totalInterest"[^>]*>\$3,199\.\d\d</);
    expect(body).toMatch(/data-result="periods"[^>]*>60</);
  });

  it("shows no date until the browser knows today", () => {
    expect(body).toMatch(/data-result="payoffDate"[^>]*>\s*–\s*</);
  });

  it("labels every control", () => {
    for (const label of [
      "Loan amount",
      "Annual interest rate",
      "Years",
      "Payment frequency",
      "Extra payment",
      "First payment date",
      "Currency",
    ]) {
      expect(body).toContain(`>${label}`);
    }
  });

  it("leaves the YMYL notice to ToolLayout", () => {
    expect(body).not.toContain("not financial advice");
  });
});

// The Arabic page: the island gets its reviewed strings and the Saudi currency locale from
// its page (currencyLocaleProps), and formats in `ar` with Western digits.
describe("LoanCalculator (server render on an Arabic page)", () => {
  const { body } = render(LoanCalculator, {
    props: { locale: "ar", strings: localeStrings("ar", ["ln"]), currencyLocale: "ar-SA" },
  });
  const FSI = "⁨";
  const PDI = "⁩";

  it("renders in Arabic, in SAR, with Western digits", () => {
    expect(body).toContain(`>${ar["ln.amount"]}`);
    expect(body).toMatch(/data-result="payment"[^>]*>\u200f386\.66\u00a0ر\.س\.\u200f</);
    expect(body).toMatch(/data-result="periods"[^>]*>60</);
  });

  it("isolates the figures inside its sentences", () => {
    expect(body).toContain(`السنة ${FSI}1${PDI}`);
    expect(body).toContain(`وعددها ${FSI}60${PDI}.`);
  });
});
