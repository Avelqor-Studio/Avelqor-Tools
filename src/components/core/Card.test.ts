import { createRawSnippet } from "svelte";
import { render } from "svelte/server";
import { describe, expect, it } from "vitest";
import Card from "./Card.svelte";

type Props = NonNullable<NonNullable<Parameters<typeof render<typeof Card>>[1]>["props"]>;

const snippet = (markup: string) => createRawSnippet(() => ({ render: () => markup }));
// Hydration markers (`<!--[-->`) stripped, so assertions read the plain markup.
const html = (props: Props): string => render(Card, { props }).body.replaceAll(/<!--.*?-->/g, "");

describe("Card", () => {
  it("renders a div with md padding by default", () => {
    const out = html({ children: snippet("<p>Body</p>") });
    expect(out).toMatch(/^<div class="card card-pad-md[ "]/);
    expect(out).toContain("<p>Body</p>");
    expect(out).not.toContain("card-header");
  });

  it("renders the chosen element with padding", () => {
    expect(html({ as: "section", padding: "lg" })).toMatch(/^<section class="card card-pad-lg[ "]/);
    expect(html({ as: "article" })).toMatch(/^<article class="card card-pad-md[ "]/);
  });

  it("renders the header snippet in a plain div and passes attributes through", () => {
    const out = html({
      as: "section",
      "aria-labelledby": "t",
      header: snippet('<h2 id="t">Title</h2>'),
      children: snippet("<p>Body</p>"),
    });
    expect(out).toContain('aria-labelledby="t"');
    expect(out).toMatch(/<div class="card-header[ "][^>]*><h2 id="t">Title<\/h2><\/div>/);
    expect(out).not.toContain("<header");
    expect(out.indexOf("Title")).toBeLessThan(out.indexOf("Body"));
  });
});
