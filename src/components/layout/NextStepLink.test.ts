import { render } from "svelte/server";
import { describe, expect, it } from "vitest";
import NextStepLink from "./NextStepLink.svelte";

describe("NextStepLink", () => {
  it("renders the plain target path before hydration", () => {
    const { body } = render(NextStepLink, { props: { path: "/target/", label: "Target tool" } });
    expect(body.replaceAll(/<!--.*?-->/g, "")).toBe('<a href="/target/">Target tool</a>');
  });
});
