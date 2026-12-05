import { Check, X } from "lucide";
import { render } from "svelte/server";
import { describe, expect, it } from "vitest";
import Icon from "./Icon.svelte";

const svg = (props: Parameters<typeof render<typeof Icon>>[1]["props"]): string =>
  render(Icon, { props }).body;

describe("Icon", () => {
  it("renders the icon paths with fixed Lucide attributes", () => {
    const html = svg({ icon: Check });
    expect(html).toContain('<path d="M20 6 9 17l-5-5"/>');
    expect(html).toContain('viewBox="0 0 24 24"');
    expect(html).toContain('fill="none"');
    expect(html).toContain('stroke="currentColor"');
    expect(html).toContain('stroke-width="2"');
    expect(html).toContain('stroke-linecap="round"');
    expect(html).toContain('stroke-linejoin="round"');
    expect(html).toContain('focusable="false"');
    expect(html).not.toContain("M18 6 6 18");
  });

  it("is decorative without a label", () => {
    const html = svg({ icon: Check });
    expect(html).toContain('aria-hidden="true"');
    expect(html).not.toContain("role=");
    expect(html).not.toContain("aria-label");
  });

  it("is a labelled image with a label", () => {
    const html = svg({ icon: X, label: "Close" });
    expect(html).toContain('role="img"');
    expect(html).toContain('aria-label="Close"');
    expect(html).not.toContain("aria-hidden");
  });

  it("applies size and class", () => {
    expect(svg({ icon: Check })).toMatch(/width="24" height="24"/);
    expect(svg({ icon: Check, size: 16 })).toMatch(/width="16" height="16"/);
    expect(svg({ icon: Check, size: "1em" })).toMatch(/width="1em" height="1em"/);
    expect(svg({ icon: Check, class: "status-icon" })).toContain('class="status-icon"');
  });

  it("escapes attribute values in icon data", () => {
    const html = svg({ icon: [["path", { d: '"><script>&' }]] });
    expect(html).toContain('d="&quot;&gt;&lt;script&gt;&amp;"');
    expect(html).not.toContain("<script>");
  });
});
