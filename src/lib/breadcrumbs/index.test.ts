import { describe, expect, it } from "vitest";
import { getHub } from "../../tools/registry";
import { hubBreadcrumbs, toolBreadcrumbs } from "./index";

describe("toolBreadcrumbs", () => {
  it("builds Home › Hub › Tool with root-relative paths", () => {
    const tool = { category: "finance", slugs: { en: "compound-interest-calculator" } } as const;
    expect(toolBreadcrumbs(tool, "Compound interest calculator", "en")).toEqual([
      { name: "Home", path: "/" },
      { name: "Finance", path: "/finance/" },
      { name: "Compound interest calculator", path: "/compound-interest-calculator/" },
    ]);
  });

  it("names the hub from the UI strings", () => {
    const tool = { category: "qr", slugs: { en: "wifi-qr-code" } } as const;
    expect(toolBreadcrumbs(tool, "WiFi QR code generator", "en")[1]).toEqual({
      name: "QR codes",
      path: "/qr/",
    });
  });
});

describe("hubBreadcrumbs", () => {
  it("builds Home › Hub, named like the hub crumb of a tool trail", () => {
    const crumbs = hubBreadcrumbs(getHub("qr"), "en");
    expect(crumbs).toEqual([
      { name: "Home", path: "/" },
      { name: "QR codes", path: "/qr/" },
    ]);
    const tool = { category: "qr", slugs: { en: "wifi-qr-code" } } as const;
    expect(toolBreadcrumbs(tool, "WiFi QR code generator", "en").slice(0, 2)).toEqual(crumbs);
  });
});
