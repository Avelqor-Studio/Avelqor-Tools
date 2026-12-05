import type { Page } from "@playwright/test";
import { expectNoAxeViolations } from "./helpers/axe";
import { expect, test } from "./helpers/fixtures";
import { expectNoUserDataRequests } from "./helpers/network";
import { addressState, downloadWith, expectScans, openQr } from "./helpers/qr";

// The WiFi QR code page: the generator's engine with the WiFi preset. The decoder reads
// back what a phone would, including the five characters that must be escaped; the password never
// reaches the share link.
const PAGE = "/wifi-qr-code/";
const preview = (page: Page) => page.locator(".preview");

test("shows the WiFi page: sections, preset, empty state, no violations", async ({
  page,
  cspViolations,
}) => {
  const problems = await openQr(page, PAGE);
  await expect(page).toHaveTitle("WiFi QR Code Generator – Share Your Network Without Typing");
  await expect(
    page.getByRole("heading", { level: 1, name: "WiFi QR Code Generator" }),
  ).toBeVisible();
  await expect(page.getByRole("heading", { level: 2, name: "How it works" })).toBeVisible();
  await expect(
    page.getByRole("heading", { level: 2, name: "Frequently asked questions" }),
  ).toBeVisible();

  // The preset fixes the type: no type chooser, the WiFi fields come first.
  await expect(page.getByRole("radio", { name: "Website link" })).toHaveCount(0);
  await expect(page.getByLabel("Network name (SSID)")).toBeVisible();
  await expect(preview(page)).toHaveAttribute("data-state", "empty");

  const example = page.locator('[data-section="worked-example"]');
  await expect(example).toContainText("WIFI:T:WPA;S:CafeGuest;P:river-stone-lantern;H:false;;");
  await expect(page.locator("main")).not.toContainText("{{");

  await expectNoAxeViolations(page);
  await page.emulateMedia({ colorScheme: "dark" });
  await expectNoAxeViolations(page);
  expect(cspViolations).toEqual([]);
  expect(problems).toEqual([]);
});

test('a name and password with ; , : \\ " scan back escaped, as PNG and SVG', async ({ page }) => {
  const problems = await openQr(page, PAGE);
  await page.getByLabel("Network name (SSID)").fill('My;Net,work:"1"\\');
  await page.getByLabel("Password").fill('pa\\ss;word:,"x');
  await page.getByRole("checkbox", { name: "Hidden network" }).check();
  await expect(preview(page)).toHaveAttribute("data-state", "code");
  await expectScans(
    page,
    'WIFI:T:WPA;S:My\\;Net\\,work\\:\\"1\\"\\\\;P:pa\\\\ss\\;word\\:\\,\\"x;H:true;;',
  );
  expect(problems).toEqual([]);
});

test("an open network has no password and says so in the code", async ({ page }) => {
  await openQr(page, PAGE);
  await page.getByLabel("Network name (SSID)").fill("Guest Net");
  await page.getByLabel("Password").fill("will be dropped");
  await page.getByRole("radio", { name: "None (open network)" }).check();
  await expect(page.getByLabel("Password")).toHaveCount(0);
  await expectScans(page, "WIFI:T:nopass;S:Guest Net;H:false;;", ["png"]);
});

test("reports a missing name and a short password before any file is saved", async ({ page }) => {
  const problems = await openQr(page, PAGE);
  await page.getByRole("button", { name: "Download PNG" }).click();
  await expect(page.getByLabel("Network name (SSID)")).toHaveAttribute("aria-invalid", "true");
  await expect(page.getByLabel("Password")).toHaveAttribute("aria-invalid", "true");

  await page.getByLabel("Network name (SSID)").fill("Home");
  await page.getByLabel("Password").fill("short");
  await expect(page.getByText("This is too short.")).toBeVisible();
  await expect(preview(page)).toHaveAttribute("data-state", "empty");

  await page.getByLabel("Password").fill("long enough");
  await expect(preview(page)).toHaveAttribute("data-state", "code");
  expect(problems).toEqual([]);
});

test("the share link restores the network name and never carries the password", async ({
  page,
}) => {
  await openQr(page, PAGE);
  await page.getByLabel("Network name (SSID)").fill("Share Net");
  await page.getByLabel("Password").fill("super-secret-pass");
  await expect(preview(page)).toHaveAttribute("data-state", "code");
  // Nothing reaches the address while typing, password or not.
  expect(await addressState(page)).toEqual({ search: "", hash: "" });
  await page.getByRole("button", { name: "Copy link" }).click();
  await expect.poll(async () => (await addressState(page)).hash).toContain("ws=Share%20Net");

  const { hash } = await addressState(page);
  expect(hash).not.toContain("super-secret-pass");
  expect(hash).not.toMatch(/[&#]wp=/);
  expect(await page.evaluate(() => window.location.href)).not.toContain("super-secret-pass");

  await page.reload();
  await page.waitForFunction(() => !document.querySelector("astro-island[ssr]"));
  await expect(page.getByLabel("Network name (SSID)")).toHaveValue("Share Net");
  await expect(page.getByLabel("Password")).toHaveValue("");
});

test("makes no request carrying user data while typing and downloading", async ({ page }) => {
  await openQr(page, PAGE);
  await expectNoUserDataRequests(page, async () => {
    await page.getByLabel("Network name (SSID)").fill("PrivateNetwork");
    await page.getByLabel("Password").fill("private-password-123");
    await expect(preview(page)).toHaveAttribute("data-state", "code");
    await downloadWith(page, "Download PNG");
    await downloadWith(page, "Download SVG");
  });
});

test("works by keyboard: fill, choose the security, download", async ({ page }) => {
  const problems = await openQr(page, PAGE);
  await page.getByLabel("Network name (SSID)").focus();
  await page.keyboard.type("KeyboardNet");
  await page.keyboard.press("Tab");
  await expect(page.getByRole("radio", { name: "WPA or WPA2" })).toBeFocused();
  await page.keyboard.press("ArrowRight");
  await expect(page.getByRole("radio", { name: "WEP (old, insecure)" })).toBeChecked();
  await page.keyboard.press("Tab");
  await page.keyboard.type("12345");
  await expect(preview(page)).toHaveAttribute("data-state", "code");

  await page.getByRole("button", { name: "Download PNG" }).focus();
  const download = page.waitForEvent("download");
  await page.keyboard.press("Enter");
  expect((await download).suggestedFilename()).toBe("qr-code-wifi.png");
  expect(problems).toEqual([]);
});

test("fits a 360 px screen with no sideways page scroll", async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 800 });
  await openQr(page, PAGE);
  await page.getByLabel("Network name (SSID)").fill("Narrow");
  await page.getByLabel("Password").fill("narrow screen pass");
  await expect(preview(page)).toHaveAttribute("data-state", "code");
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
  );
  expect(overflow).toBe(0);
  await expectNoAxeViolations(page);
});

test("the network name is limited to 32 bytes: 17 Arabic letters are too long", async ({
  page,
}) => {
  await openQr(page, PAGE);
  await expect(page.getByText("At most 32 bytes.")).toBeVisible();
  await page.getByLabel("Network name (SSID)").fill("ش".repeat(16));
  await page.getByLabel("Password").fill("0123456789abcdef".repeat(4));
  await expect(preview(page)).toHaveAttribute("data-state", "code");
  await page.getByLabel("Network name (SSID)").fill("ش".repeat(17));
  await expect(page.getByLabel("Network name (SSID)")).toHaveAttribute("aria-invalid", "true");
  await expect(page.getByText("This is too long.")).toBeVisible();
  await expect(preview(page)).toHaveAttribute("data-state", "empty");
});
