import { render } from "svelte/server";
import { describe, expect, it } from "vitest";
import CompoundInterest from "./CompoundInterest.svelte";

// The server render is the page's HTML before hydration: page locale and USD, like the worked
// example, so hydration starts from the same text.
describe("CompoundInterest (server render)", () => {
  const { body } = render(CompoundInterest, { props: { locale: "en" } });

  it("shows the default results", () => {
    expect(body).toMatch(/data-result="finalBalance"[^>]*>\$31,998\.32</);
    expect(body).toMatch(/data-result="totalContributions"[^>]*>\$22,000\.00</);
    expect(body).toMatch(/data-result="totalInterest"[^>]*>\$9,998\.32</);
  });

  it("labels every control", () => {
    for (const label of ["Initial deposit", "Monthly contribution", "Years", "Currency"]) {
      expect(body).toContain(`>${label}`);
    }
  });

  it("leaves the YMYL notice to ToolLayout", () => {
    expect(body).not.toContain("not financial advice");
  });
});
