import { deflateSync } from "node:zlib";
import type { Page } from "@playwright/test";
import { placeLogo } from "../../src/lib/qr/logo";
import { buildMatrix } from "../../src/lib/qr/matrix";
import { FINDER_STYLES, MODULE_STYLES, type QrStyle } from "../../src/lib/qr/options";
import { rgbaPng } from "../../src/lib/qr/png";
import { renderSvg } from "../../src/lib/qr/render-svg";
import { expectNoAxeViolations } from "./helpers/axe";
import { expect, test } from "./helpers/fixtures";
import { expectNoUserDataRequests } from "./helpers/network";
import { addressState, decodeQr, expectScans, openQr } from "./helpers/qr";

// Styles and logo of the QR generator (the generator's other e2e checks are in qr-generator.spec.ts).
// Every offered style, with and without a logo, is drawn as an SVG and decoded after the browser
// itself rasterizes it; the island's own downloads are decoded the same way. Warnings for the logo
// are each reached from the UI, and the logo never leaves the page: not in a request, not in the
// share link.
const PAGE = "/qr-code-generator/";
const OFFERED: QrStyle[] = MODULE_STYLES.flatMap((module) =>
  FINDER_STYLES.map((corner) => ({ module, finderOuter: corner, finderInner: corner })),
);

/** A logo like a real one: a red disc with a white bar, transparent around it. */
function logoPixels(size = 120): Uint8ClampedArray {
  const rgba = new Uint8ClampedArray(size * size * 4);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const inside = Math.hypot(x - size / 2, y - size / 2) < size * 0.45;
      const bar = Math.abs(x - size / 2) < size * 0.12;
      rgba.set(
        inside ? (bar ? [255, 255, 255, 255] : [200, 30, 40, 255]) : [0, 0, 0, 0],
        (y * size + x) * 4,
      );
    }
  }
  return rgba;
}
const LOGO_PNG = Buffer.from(rgbaPng(logoPixels(), 120, 120));
const logoFile = { name: "logo.png", mimeType: "image/png", buffer: LOGO_PNG };

const preview = (page: Page) => page.locator(".preview");
const notes = (page: Page) => page.locator(".notes");
const radio = (page: Page, group: string, name: string) =>
  page.getByRole("radiogroup", { name: group }).getByRole("radio", { name, exact: true });

async function openPanel(page: Page): Promise<void> {
  await page.locator("summary", { hasText: "Colors, shapes and logo" }).click();
  await expect(page.getByLabel("Code color")).toBeVisible();
}

test("every offered style scans as an SVG the browser draws, with and without a logo", async ({
  page,
}) => {
  await openQr(page, PAGE);
  const text = "https://example.com/menu/today";
  const plain = buildMatrix(text, "M");
  const high = buildMatrix(text, "H");
  if (!plain || !high) throw new Error("matrix");
  const placed = placeLogo(high, "large");
  if (!placed.ok) throw new Error("no logo room");
  const image = {
    width: 120,
    height: 120,
    rgba: logoPixels(),
    dataUri: `data:image/png;base64,${LOGO_PNG.toString("base64")}`,
  };
  const base = { foreground: "#000000", background: "#ffffff", quietZone: 4 };
  for (const style of OFFERED) {
    const name = `${style.module}/${style.finderOuter}`;
    const svg = renderSvg(plain, { ...base, style });
    expect(await decodeQr(page, Buffer.from(svg), "image/svg+xml"), name).toBe(text);
    const withLogo = renderSvg(high, { ...base, style, logo: { box: placed.box, image } });
    expect(withLogo).toContain('<image href="data:image/png;base64,');
    expect(await decodeQr(page, Buffer.from(withLogo), "image/svg+xml"), `${name} + logo`).toBe(
      text,
    );
  }
});

test("module shape and corner style change the code, scan, and come back from the share link", async ({
  page,
  cspViolations,
}) => {
  const problems = await openQr(page, PAGE);
  await page.getByLabel("Website address").fill("example.com/styled");
  await expect(preview(page)).toHaveAttribute("data-state", "code");
  await openPanel(page);
  await radio(page, "Module shape", "Dots").check();
  await radio(page, "Corner style", "Circle").check();
  // Curved shapes are drawn antialiased, the plain style with crisp edges.
  await expect(preview(page).locator("svg")).not.toHaveAttribute("shape-rendering", "crispEdges");
  await expect(notes(page).locator("li")).toHaveCount(0);
  await expectScans(page, "https://example.com/styled");

  await page.getByRole("button", { name: "Copy link" }).click();
  await expect.poll(async () => (await addressState(page)).hash).toContain("ms=dots");
  const { hash } = await addressState(page);
  expect(hash).toContain("fo=circle");
  expect(hash).toContain("fi=circle");

  await page.reload();
  await page.waitForFunction(() => !document.querySelector("astro-island[ssr]"));
  await openPanel(page);
  await expect(radio(page, "Module shape", "Dots")).toBeChecked();
  await expect(radio(page, "Corner style", "Circle")).toBeChecked();
  await expect(preview(page).locator("svg")).not.toHaveAttribute("shape-rendering", "crispEdges");
  expect(cspViolations).toEqual([]);
  expect(problems).toEqual([]);
});

test("a logo raises error correction to High, scans as PNG and SVG, and stays out of the link", async ({
  page,
  cspViolations,
}) => {
  const problems = await openQr(page, PAGE);
  await page.getByLabel("Website address").fill("example.com/menu");
  await openPanel(page);
  await expect(radio(page, "Error correction", "Medium")).toBeChecked();
  await page.getByLabel("Logo (optional)").setInputFiles(logoFile);
  await expect(page.getByText("Logo added. Error correction is set to High.")).toBeVisible();
  await expect(radio(page, "Error correction", "High")).toBeChecked();
  await expect(preview(page).locator("image")).toHaveAttribute("href", /^data:image\/png;base64,/);
  await expectScans(page, "https://example.com/menu", ["png", "svg"], { logo: true });

  await radio(page, "Logo size", "Large").check();
  await expectScans(page, "https://example.com/menu", ["png"]);

  await page.getByRole("button", { name: "Copy link" }).click();
  await expect(page.getByText("The logo is not part of the link")).toBeVisible();
  const { hash } = await addressState(page);
  expect(hash).toContain("ls=large");
  expect(hash).not.toMatch(/data|base64|png/i);

  await page.getByRole("button", { name: "Remove logo" }).click();
  await expect(preview(page).locator("image")).toHaveCount(0);
  await page.getByLabel("Logo (optional)").setInputFiles(logoFile);
  await page.getByRole("button", { name: "Reset" }).click();
  await expect(preview(page).locator("image")).toHaveCount(0);
  expect(cspViolations).toEqual([]);
  expect(problems).toEqual([]);
});

test("each logo warning is reached from the UI, before the download", async ({ page }) => {
  const problems = await openQr(page, PAGE);
  const address = page.getByLabel("Website address");
  await address.fill("example.com/menu/today?table=12");
  await openPanel(page);
  await page.getByLabel("Logo (optional)").setInputFiles(logoFile);
  await expect(preview(page).locator("image")).toHaveCount(1);
  await expect(notes(page).locator("li")).toHaveCount(0);

  // Quartile corrects less: a large logo takes much of what it can repair.
  await radio(page, "Logo size", "Large").check();
  await radio(page, "Error correction", "Quartile").check();
  await expect(notes(page)).toContainText(
    "hides a large share of what error correction can repair",
  );
  await expectScans(page, "https://example.com/menu/today?table=12", ["png"]);

  // Low cannot repair what any logo hides here: the logo is left out, and the file still scans.
  await radio(page, "Error correction", "Low").check();
  await expect(notes(page)).toContainText("this error correction level cannot repair");
  await expect(preview(page).locator("image")).toHaveCount(0);

  // Short content at High: the large box does not fit the limit and is made smaller.
  await radio(page, "Error correction", "High").check();
  await address.fill("ex.co/a");
  await expect(notes(page)).toContainText("smaller than the size you chose");

  // Round corners with a logo.
  await radio(page, "Corner style", "Rounded").check();
  await expect(notes(page)).toContainText("Rounded or circle corners with a logo");

  // Long content puts an alignment pattern in the middle: no room for the logo.
  await address.fill(`example.com/${"a".repeat(80)}`);
  await expect(notes(page)).toContainText("cover a pattern that scanners need");
  await expect(preview(page).locator("image")).toHaveCount(0);
  await expectScans(page, `https://example.com/${"a".repeat(80)}`, ["svg"]);
  expect(problems).toEqual([]);
});

test("refuses a file that is not PNG, JPG or WebP, by its contents too", async ({ page }) => {
  await openQr(page, PAGE);
  await page.getByLabel("Website address").fill("example.com");
  await openPanel(page);
  const picker = page.getByLabel("Logo (optional)");
  await picker.setInputFiles({
    name: "logo.svg",
    mimeType: "image/svg+xml",
    buffer: Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"/>'),
  });
  await expect(page.getByText("Choose a PNG, JPG or WebP file.")).toBeVisible();
  await picker.setInputFiles({
    name: "renamed.png",
    mimeType: "image/png",
    buffer: Buffer.from("not a png"),
  });
  await expect(page.getByText("Choose a PNG, JPG or WebP file.")).toBeVisible();
  await expect(radio(page, "Error correction", "Medium")).toBeChecked();
  await expect(preview(page).locator("image")).toHaveCount(0);
});

test("the logo is never sent anywhere while styling and downloading", async ({ page }) => {
  await openQr(page, PAGE);
  await expectNoUserDataRequests(page, async () => {
    await page.getByLabel("Website address").fill("https://example.com/private?token=abc123");
    await openPanel(page);
    await radio(page, "Module shape", "Rounded").check();
    await page.getByLabel("Logo (optional)").setInputFiles(logoFile);
    await expect(preview(page).locator("image")).toHaveCount(1);
    await expectScans(page, "https://example.com/private?token=abc123", ["png", "svg"], {
      logo: true,
    });
  });
});

test("the open panel with a logo has no axe violations in either theme, and fits 360 px", async ({
  page,
}) => {
  await page.setViewportSize({ width: 360, height: 800 });
  await openQr(page, PAGE);
  await page.getByLabel("Website address").fill("example.com/menu");
  await openPanel(page);
  await expectNoAxeViolations(page);
  await page.getByLabel("Logo (optional)").setInputFiles(logoFile);
  await expect(page.getByRole("button", { name: "Remove logo" })).toBeVisible();
  await expectNoAxeViolations(page);
  await page.emulateMedia({ colorScheme: "dark" });
  await expectNoAxeViolations(page);
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
  );
  expect(overflow).toBe(0);
});

test("works by keyboard: open the panel, pick a shape and a corner style", async ({ page }) => {
  const problems = await openQr(page, PAGE);
  await page.getByLabel("Website address").fill("example.com/keys");
  await page.locator("summary", { hasText: "Colors, shapes and logo" }).focus();
  await page.keyboard.press("Enter");
  await radio(page, "Module shape", "Square").focus();
  await page.keyboard.press("ArrowRight");
  await expect(radio(page, "Module shape", "Rounded")).toBeChecked();
  await radio(page, "Corner style", "Square").focus();
  await page.keyboard.press("ArrowRight");
  await page.keyboard.press("ArrowRight");
  await expect(radio(page, "Corner style", "Circle")).toBeChecked();
  await expectScans(page, "https://example.com/keys", ["png"]);
  expect(problems).toEqual([]);
});

/** A PNG file of `width` × `height` (8-bit RGBA, a red square on transparent), via Node's zlib. */
function pngFile(width: number, height: number): Buffer {
  const crcTable = Array.from({ length: 256 }, (_, n) => {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    return c >>> 0;
  });
  const crc = (bytes: Buffer) => {
    let c = 0xffffffff;
    for (const byte of bytes) c = (crcTable[(c ^ byte) & 0xff] ?? 0) ^ (c >>> 8);
    return (c ^ 0xffffffff) >>> 0;
  };
  const chunk = (type: string, data: Buffer) => {
    const body = Buffer.concat([Buffer.from(type, "latin1"), data]);
    const length = Buffer.alloc(4);
    length.writeUInt32BE(data.length);
    const sum = Buffer.alloc(4);
    sum.writeUInt32BE(crc(body));
    return Buffer.concat([length, body, sum]);
  };
  const header = Buffer.alloc(13);
  header.writeUInt32BE(width, 0);
  header.writeUInt32BE(height, 4);
  header.set([8, 6, 0, 0, 0], 8);
  const row = Buffer.alloc(1 + width * 4);
  for (let x = width / 4; x < (3 * width) / 4; x++) row.set([200, 30, 40, 255], 1 + x * 4);
  const blank = Buffer.alloc(1 + width * 4);
  const rows: Buffer[] = [];
  for (let y = 0; y < height; y++) rows.push(y >= height / 4 && y < (3 * height) / 4 ? row : blank);
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk("IHDR", header),
    chunk("IDAT", deflateSync(Buffer.concat(rows))),
    chunk("IEND", Buffer.alloc(0)),
  ]);
}

test("a 4096 px logo is decoded within the cap; a picture over 25 megapixels is refused unread", async ({
  page,
}) => {
  await openQr(page, PAGE);
  await page.getByLabel("Website address").fill("example.com/menu");
  await openPanel(page);
  const picker = page.getByLabel("Logo (optional)");
  // Only the header is read: 6000 × 6000 is refused before anything is decoded.
  const header = pngFile(8, 8);
  header.writeUInt32BE(6000, 16);
  header.writeUInt32BE(6000, 20);
  await picker.setInputFiles({ name: "huge.png", mimeType: "image/png", buffer: header });
  await expect(page.getByText("This picture is over 25 megapixels.")).toBeVisible();
  await expect(preview(page).locator("image")).toHaveCount(0);

  await picker.setInputFiles({
    name: "big.png",
    mimeType: "image/png",
    buffer: pngFile(4096, 4096),
  });
  await expect(page.getByText("Logo added. Error correction is set to High.")).toBeVisible();
  const href = await preview(page).locator("image").getAttribute("href");
  const embedded = await page.evaluate(async (src) => {
    const image = new Image();
    image.src = src ?? "";
    await image.decode();
    return [image.naturalWidth, image.naturalHeight];
  }, href);
  expect(embedded).toEqual([512, 512]);
  await expectScans(page, "https://example.com/menu", ["png"]);
});

test("focus follows the logo controls when a logo is added and removed", async ({ page }) => {
  await openQr(page, PAGE);
  await page.getByLabel("Website address").fill("example.com/menu");
  await openPanel(page);
  await expect(page.getByRole("group", { name: "Colors, shapes and logo" })).toBeVisible();
  await page.getByLabel("Logo (optional)").setInputFiles(logoFile);
  await expect(radio(page, "Logo size", "Medium")).toBeFocused();
  await page.getByRole("button", { name: "Remove logo" }).click();
  await expect(page.getByLabel("Logo (optional)")).toBeFocused();
});

// The warnings are a polite live region, so every state they pass through is spoken. Adding a
// logo sets High error correction in the same step: the region must never show the "Choose High
// error correction" warning on the way, which it did for one debounce while the code still used
// Medium.
test("adding a logo never passes through a stale warning", async ({ page }) => {
  await openQr(page, PAGE);
  await page.getByLabel("Website address").fill("example.com/menu");
  await openPanel(page);
  await expect(preview(page)).toHaveAttribute("data-state", "code");
  await notes(page).evaluate((region) => {
    const said: string[] = [];
    (window as unknown as { said: string[] }).said = said;
    new MutationObserver(() => said.push(region.textContent ?? "")).observe(region, {
      childList: true,
      characterData: true,
      subtree: true,
    });
  });
  await page.getByLabel("Logo (optional)").setInputFiles(logoFile);
  await expect(preview(page).locator("image")).toHaveCount(1);
  await expect(radio(page, "Error correction", "High")).toBeChecked();
  // Longer than the debounce, so a late change would have been recorded.
  await page.waitForTimeout(500);
  const said = await page.evaluate(() => (window as unknown as { said: string[] }).said);
  expect(said.length).toBeGreaterThan(0);
  expect(said.filter((text) => text.includes("Choose High error correction"))).toEqual([]);
});

test("a lazy chunk that fails to load shows Try again, and the retry loads it", async ({
  page,
}) => {
  let fail = true;
  const chunks = /\/_astro\/(?:StyleControls|render)\.[\w-]+\.js$/;
  await page.route(chunks, (route) => (fail ? route.abort() : route.continue()));
  await openQr(page, PAGE);
  await page.getByLabel("Website address").fill("example.com/retry");
  await expect(preview(page)).toHaveAttribute("data-state", "code");
  const notice = "This part of the tool couldn't load.";
  // The drawing code failed: the plain preview stays, the notice is announced when it appears, and
  // a download says what happened.
  await expect(page.locator(".result .load-failed").getByText(notice)).toBeVisible();
  await expect(page.locator("[data-announcer]")).toContainText(notice);
  // Every download try says it again, though the text is the same: the region is cleared first,
  // so the DOM changes and a screen reader speaks.
  await page.locator("[data-announcer]").evaluate((region) => {
    const said: string[] = [];
    (window as unknown as { said: string[] }).said = said;
    new MutationObserver(() => said.push(region.textContent ?? "")).observe(region, {
      childList: true,
      characterData: true,
      subtree: true,
    });
  });
  const said = () => page.evaluate(() => (window as unknown as { said: string[] }).said);
  for (const tries of [1, 2]) {
    await page.getByRole("button", { name: "Download PNG" }).click();
    await expect
      .poll(async () => (await said()).filter((text) => text.includes(notice)).length)
      .toBe(tries);
  }
  await expect(page.locator("[data-announcer]")).toContainText(notice);
  // The style panel failed too: its own notice, and the server-rendered fields still work.
  await page.locator("summary", { hasText: "Colors, shapes and logo" }).click();
  await expect(page.locator(".style").getByText(notice)).toBeVisible();
  await expect(page.getByLabel("Code color")).toBeVisible();

  fail = false;
  // Each Try again is removed once its chunk loads; focus moves to what it stood in for.
  await page.locator(".style").getByRole("button", { name: "Try again" }).click();
  await expect(page.getByRole("radiogroup", { name: "Module shape" })).toBeVisible();
  await expect(radio(page, "Module shape", "Square")).toBeFocused();
  await page.locator(".result").getByRole("button", { name: "Try again" }).click();
  await expect(page.locator(".result .load-failed")).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Download PNG" })).toBeFocused();
  await expectScans(page, "https://example.com/retry", ["png", "svg"]);
});

test.describe("without JavaScript", () => {
  test.use({ javaScriptEnabled: false });

  test("the panel already holds colors, error correction and quiet zone", async ({ page }) => {
    await page.goto(PAGE);
    await page.locator("summary", { hasText: "Colors, shapes and logo" }).click();
    await expect(page.getByLabel("Code color")).toBeVisible();
    await expect(page.getByLabel("Background color")).toBeVisible();
    await expect(page.getByRole("radiogroup", { name: "Error correction" })).toBeVisible();
    await expect(page.getByText("Low recovers about 7% of a damaged code")).toBeVisible();
    await expect(page.getByLabel("Quiet zone (modules)")).toBeVisible();
  });
});
