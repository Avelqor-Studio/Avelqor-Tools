import { ArrowRight, Copy } from "lucide";
import { createRawSnippet } from "svelte";
import { render } from "svelte/server";
import { describe, expect, it } from "vitest";
import Button from "./Button.svelte";

type Props = Parameters<typeof render<typeof Button>>[1]["props"];

const text = (label: string) => createRawSnippet(() => ({ render: () => `<span>${label}</span>` }));
const html = (props: Props): string => render(Button, { props }).body;
const tag = (markup: string): string => /<(?:button|a)\b[^>]*>/.exec(markup)?.[0] ?? "";

describe("Button", () => {
  it("renders a primary md button of type button by default", () => {
    const out = tag(html({ children: text("Save") }));
    expect(out).toMatch(/^<button/);
    expect(out).toContain('type="button"');
    expect(out).toMatch(/class="btn btn-primary btn-md[ "]/);
    expect(out).not.toContain("disabled");
    expect(out).not.toContain("aria-busy");
  });

  it("applies variant, size and type", () => {
    const out = tag(html({ children: text("Go"), variant: "ghost", size: "sm", type: "submit" }));
    expect(out).toMatch(/class="btn btn-ghost btn-sm[ "]/);
    expect(out).toContain('type="submit"');
  });

  it("renders a link in any variant when href is given", () => {
    const out = tag(html({ children: text("Open"), href: "/tools/", variant: "secondary" }));
    expect(out).toMatch(/^<a/);
    expect(out).toContain('href="/tools/"');
    expect(out).toContain("btn-secondary");
    expect(out).not.toContain("type=");
    expect(out).not.toContain("disabled");
  });

  it("uses the native disabled attribute", () => {
    expect(tag(html({ children: text("Save"), disabled: true }))).toMatch(/\sdisabled(?:=""|\s|>)/);
  });

  it("keeps the label and stays focusable while loading", () => {
    const markup = html({ children: text("Save"), loading: true });
    const out = tag(markup);
    expect(out).toContain('aria-busy="true"');
    expect(out).toContain('aria-disabled="true"');
    expect(out).not.toMatch(/\sdisabled/);
    expect(markup).toContain("<span>Save</span>");
    expect(markup).toMatch(/class="spinner[ "][^>]*>.*?aria-hidden="true"/s);
  });

  it("names an icon-only button with its label", () => {
    const markup = html({ icon: Copy, label: "Copy link" });
    expect(tag(markup)).toContain('aria-label="Copy link"');
    expect(tag(markup)).toContain("btn-icon-only");
    expect(markup).toContain('aria-hidden="true"');
  });

  it("places the icon before or after the label and sizes it with the button", () => {
    const start = html({ children: text("Next"), icon: ArrowRight });
    const end = html({ children: text("Next"), icon: ArrowRight, iconPosition: "end", size: "sm" });
    expect(start.indexOf("<svg")).toBeLessThan(start.indexOf("Next"));
    expect(start).toMatch(/width="20" height="20"/);
    expect(end.indexOf("<svg")).toBeGreaterThan(end.indexOf("Next"));
    expect(end).toMatch(/width="16" height="16"/);
  });

  it("passes the listed attributes through", () => {
    const out = tag(
      html({
        children: text("Save"),
        class: "wide",
        id: "save",
        tabindex: -1,
        "aria-controls": "panel",
        "aria-describedby": "hint",
        "aria-expanded": false,
      }),
    );
    expect(out).toContain('id="save"');
    expect(out).toContain('tabindex="-1"');
    expect(out).toContain('aria-controls="panel"');
    expect(out).toContain('aria-describedby="hint"');
    expect(out).toContain('aria-expanded="false"');
    expect(out).toMatch(/class="[^"]*\bwide\b/);
  });

  it("passes link attributes through on links", () => {
    const out = tag(
      html({
        children: text("Docs"),
        href: "/docs/",
        target: "_blank",
        rel: "noopener",
        id: "docs",
      }),
    );
    expect(out).toMatch(/^<a\b/);
    expect(out).toContain('target="_blank"');
    expect(out).toContain('rel="noopener"');
    expect(out).toContain('id="docs"');
  });
});
