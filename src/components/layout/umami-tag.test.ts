import { experimental_AstroContainer as AstroContainer } from "astro/container";
import { describe, expect, it } from "vitest";
import { UMAMI } from "../../config/site";
import Umami from "./Umami.astro";
import { umamiAttributes } from "./umami-tag";

describe("umamiAttributes", () => {
  it("loads only in a production build with SITE_LIVE=true", () => {
    expect(umamiAttributes({ prod: true, siteLive: "true" })).not.toBeNull();
    for (const siteLive of [undefined, "", "false", "TRUE", "1"])
      expect(umamiAttributes({ prod: true, siteLive }), String(siteLive)).toBeNull();
    expect(umamiAttributes({ prod: false, siteLive: "true" })).toBeNull();
  });

  it("sends events from the production host only, without the query or the # part", () => {
    expect(umamiAttributes({ prod: true, siteLive: "true" })).toEqual({
      src: "https://umami.avelqor.com/script.js",
      "data-website-id": "22cfb3b1-a92c-4bd9-bec2-c3bfc554e31a",
      "data-domains": "tools.avelqor.com",
      "data-exclude-search": "true",
      "data-exclude-hash": "true",
    });
  });
});

describe("Umami.astro", () => {
  it("renders nothing outside a production build (dev, tests)", async () => {
    const container = await AstroContainer.create();
    const html = await container.renderToString(Umami);
    expect(html.trim()).toBe("");
    expect(html).not.toContain(UMAMI.src);
  });
});
