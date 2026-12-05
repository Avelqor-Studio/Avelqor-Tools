/// <reference types="node" />
import { createHash } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { AUTHOR, SOCIAL_IMAGE, THEME_COLORS } from "../../src/config/site";
import { parseTokens, SCHEMES } from "../../src/styles/contrast";

const themes = parseTokens(readFileSync("src/styles/tokens.css", "utf8"));

interface ManifestIcon {
  src: string;
  sizes: string;
  type: string;
  purpose: string;
}

const manifest = JSON.parse(readFileSync("public/site.webmanifest", "utf8")) as {
  name: string;
  start_url: string;
  id: string;
  scope: string;
  display: string;
  theme_color: string;
  background_color: string;
  icons: ManifestIcon[];
};

/** Width and height from a PNG's IHDR chunk. */
function pngSize(path: string): string {
  const bytes = readFileSync(path);
  expect(bytes.subarray(1, 4).toString("ascii"), path).toBe("PNG");
  return `${bytes.readUInt32BE(16)}x${bytes.readUInt32BE(20)}`;
}

describe("site config", () => {
  it("writes the author name exactly", () => {
    expect(AUTHOR).toBe("Suliaman İbrahim");
    expect(AUTHOR.normalize("NFC")).toBe(AUTHOR);
    expect([...AUTHOR].map((char) => char.codePointAt(0))).toContain(0x0130);
  });

  it.each(SCHEMES)("keeps the %s theme color equal to --paper in tokens.css", (scheme) => {
    expect(THEME_COLORS[scheme]).toBe(themes[scheme].get("--paper")?.toLowerCase());
  });
});

describe("public/site.webmanifest", () => {
  it("names the site, uses the light theme color and the light page background", () => {
    expect(manifest.name).toBe("Avelqor Tools");
    expect(manifest.start_url).toBe("/");
    // Installable as its own window (a "browser" display mode is not installable).
    expect(manifest.id).toBe("/");
    expect(manifest.scope).toBe("/");
    expect(manifest.display).toBe("standalone");
    expect(manifest.theme_color).toBe(THEME_COLORS.light);
    expect(manifest.background_color).toBe(themes.light.get("--paper")?.toLowerCase());
  });

  it("lists 192 and 512 icons and a separate maskable 512 that exist at their stated sizes", () => {
    const listed = manifest.icons.map((icon) => `${icon.sizes} ${icon.purpose}`);
    expect(listed.toSorted()).toEqual(["192x192 any", "512x512 any", "512x512 maskable"]);
    for (const icon of manifest.icons) {
      expect(icon.type).toBe("image/png");
      expect(pngSize(`public${icon.src}`), icon.src).toBe(icon.sizes);
    }
  });

  it("is accompanied by the favicon, 32 px PNG and 180 px apple-touch icon", () => {
    expect(existsSync("public/favicon.ico")).toBe(true);
    expect(pngSize("public/favicon-32x32.png")).toBe("32x32");
    expect(pngSize("public/apple-touch-icon-180x180.png")).toBe("180x180");
  });

  // The favicons and app icons are byte copies of the Brand v2 exports (no
  // resizing, recoloring or flattening), so their SHA-256 equals the kit's manifest entry.
  it.each([
    ["public/favicon.ico", "04-Favicons-and-App-Icons/favicon.ico"],
    ["public/favicon-32x32.png", "04-Favicons-and-App-Icons/favicon-32.png"],
    ["public/apple-touch-icon-180x180.png", "04-Favicons-and-App-Icons/apple-touch-icon.png"],
    ["public/icon-192x192.png", "04-Favicons-and-App-Icons/pwa-192.png"],
    ["public/icon-512x512.png", "04-Favicons-and-App-Icons/pwa-512.png"],
    ["public/icon-maskable-512x512.png", "04-Favicons-and-App-Icons/pwa-maskable-512.png"],
  ])("%s is the Brand v2 file %s, byte for byte", (file, brand) => {
    const listed = readFileSync("docs/brand/v2.sha256", "utf8")
      .split(/\r?\n/)
      .find((line) => line.endsWith(`*./${brand}`));
    const hash = createHash("sha256").update(readFileSync(file)).digest("hex");
    expect(listed?.split(" ")[0], brand).toBe(hash);
  });
});

describe("the default social image", () => {
  const file = `public${SOCIAL_IMAGE.path}`;

  it("is a 1200×630 PNG under 100 KB, as SOCIAL_IMAGE declares", () => {
    expect(SOCIAL_IMAGE).toMatchObject({ width: 1200, height: 630, type: "image/png" });
    expect(pngSize(file)).toBe("1200x630");
    expect(readFileSync(file).length).toBeLessThan(100 * 1024);
  });

  it("is built from the unmodified Brand v2 light logo on the light page color", () => {
    const script = readFileSync("scripts/og/build.py", "utf8");
    expect(script).toContain('SOURCE = "01-Primary-Logo/Transparent/logo-full-light.png"');
    expect(script).toContain("PAPER = (0xF3, 0xF5, 0xF4, 255)");
    expect(themes.light.get("--paper")?.toLowerCase()).toBe("#f3f5f4");
  });
});
