import { experimental_AstroContainer as AstroContainer } from "astro/container";
import { describe, expect, it } from "vitest";
import type { ToolData } from "../../lib/content/schemas";
import WorkedExample from "./WorkedExample.astro";

const render = async (rows: ToolData["workedExample"]) => {
  const container = await AstroContainer.create();
  return container.renderToString(WorkedExample, { props: { rows, locale: "en" } });
};

describe("WorkedExample", () => {
  it("lists inputs and results under their headings, values in .figures", async () => {
    const html = await render({
      inputs: [
        { label: "Deposit", value: "$10,000.00" },
        { label: "Years", value: "10" },
      ],
      results: [{ label: "Final balance", value: "$16,470.09" }],
    });
    expect(html).toMatch(/<h2 id="worked-example-title"[^>]*>Worked example<\/h2>/);
    expect([...html.matchAll(/<h3[^>]*>([^<]*)<\/h3>/g)].map((m) => m[1])).toEqual([
      "Inputs",
      "Results",
    ]);
    expect([...html.matchAll(/<dt[^>]*>([^<]*)<\/dt>/g)].map((m) => m[1])).toEqual([
      "Deposit",
      "Years",
      "Final balance",
    ]);
    expect(
      [...html.matchAll(/<dd class="figures[^"]*"[^>]*>([^<]*)<\/dd>/g)].map((m) => m[1]),
    ).toEqual(["$10,000.00", "10", "$16,470.09"]);
  });

  it("renders labels and values as text, never as markup", async () => {
    const html = await render({
      inputs: [{ label: "<b>Deposit</b>", value: "<script>alert(1)</script>" }],
      results: [{ label: "Plan & goal", value: "<img src=x>" }],
    });
    expect(html).not.toMatch(/<b>|<script>|<img/);
    expect(html).toContain("&lt;b&gt;Deposit&lt;/b&gt;");
    expect(html).toContain("&lt;script&gt;alert(1)&lt;/script&gt;");
    expect(html).toContain("Plan &amp; goal");
  });
});
