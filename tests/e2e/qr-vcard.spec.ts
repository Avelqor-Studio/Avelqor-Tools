import type { Page } from "@playwright/test";
import { expectNoAxeViolations } from "./helpers/axe";
import { expect, test } from "./helpers/fixtures";
import { expectNoUserDataRequests } from "./helpers/network";
import { addressState, bytesOf, decodeQr, downloadWith, expectScans, openQr } from "./helpers/qr";

// The contact QR code page (tool id qr-vcard): the generator's engine with the vCard preset.
// The decoder reads back the vCard text, Arabic and Turkish names included.
const PAGE = "/contact-qr-code/";
const preview = (page: Page) => page.locator(".preview");

test("shows the contact page: sections, preset, empty state, no violations", async ({
  page,
  cspViolations,
}) => {
  const problems = await openQr(page, PAGE);
  await expect(page).toHaveTitle("Contact QR Code Generator – Free vCard QR, No Sign-Up");
  await expect(
    page.getByRole("heading", { level: 1, name: "Contact QR Code Generator" }),
  ).toBeVisible();
  await expect(page.getByRole("heading", { level: 2, name: "How it works" })).toBeVisible();
  await expect(
    page.getByRole("heading", { level: 2, name: "Frequently asked questions" }),
  ).toBeVisible();
  await expect(page.getByRole("radio", { name: "Website link" })).toHaveCount(0);
  await expect(page.getByLabel("First name")).toBeVisible();
  await expect(preview(page)).toHaveAttribute("data-state", "empty");

  const example = page.locator('[data-section="worked-example"]');
  await expect(example).toContainText("BEGIN:VCARD ↵ VERSION:3.0 ↵ N:Lovelace;Ada;;;");
  await expect(page.locator("main")).not.toContainText("{{");

  await expectNoAxeViolations(page);
  await page.emulateMedia({ colorScheme: "dark" });
  await expectNoAxeViolations(page);
  expect(cspViolations).toEqual([]);
  expect(problems).toEqual([]);
});

test("Arabic and Turkish names, commas and line breaks scan back as a vCard 3.0", async ({
  page,
}) => {
  const problems = await openQr(page, PAGE);
  await page.getByLabel("First name").fill("سُليمان");
  await page.getByLabel("Last name").fill("İbrahim, Ünal");
  await page.getByLabel("Company").fill("Avelqor; Studio");
  await page.getByLabel("Phone", { exact: true }).fill("+90 212 555 0100");
  await page.getByLabel("Email", { exact: true }).fill("hello@example.com");
  await page.getByLabel("Website").fill("example.com");
  await page.getByLabel("Note").fill("Arabic: مرحبا\nSecond line");
  await expect(preview(page)).toHaveAttribute("data-state", "code");

  const expected = [
    "BEGIN:VCARD",
    "VERSION:3.0",
    "N:İbrahim\\, Ünal;سُليمان;;;",
    "FN:سُليمان İbrahim, Ünal",
    "ORG:Avelqor\\; Studio",
    "TEL;TYPE=CELL:+902125550100",
    "EMAIL;TYPE=INTERNET:hello@example.com",
    "URL:https://example.com",
    "NOTE:Arabic: مرحبا\\nSecond line",
    "END:VCARD",
    "",
  ].join("\r\n");
  // FN keeps the comma escaped too.
  const escaped = expected.replace("FN:سُليمان İbrahim, Ünal", "FN:سُليمان İbrahim\\, Ünal");
  await expectScans(page, escaped);
  const png = await bytesOf(await downloadWith(page, "Download PNG"));
  expect(await decodeQr(page, png, "image/png")).toBe(escaped);
  expect(problems).toEqual([]);
});

test("needs a name or company and checks the optional fields", async ({ page }) => {
  const problems = await openQr(page, PAGE);
  await page.getByRole("button", { name: "Download SVG" }).click();
  await expect(page.getByLabel("First name")).toHaveAttribute("aria-invalid", "true");

  await page.getByLabel("Company").fill("Acme");
  await expect(preview(page)).toHaveAttribute("data-state", "code");

  await page.getByLabel("Email", { exact: true }).fill("not an address");
  await page.getByLabel("Phone", { exact: true }).fill("call me");
  await expect(page.getByText("This is not valid. Check it and try again.")).toHaveCount(2);
  await expect(preview(page)).toHaveAttribute("data-state", "empty");

  await page.getByLabel("Email", { exact: true }).fill("team@example.com");
  await page.getByLabel("Phone", { exact: true }).fill("+1 555 010 9999");
  await expect(preview(page)).toHaveAttribute("data-state", "code");
  expect(problems).toEqual([]);
});

test("the share link restores the details", async ({ page }) => {
  await openQr(page, PAGE);
  await page.getByLabel("First name").fill("Ada");
  await page.getByLabel("Last name").fill("Lovelace");
  await page.getByLabel("Phone", { exact: true }).fill("+1 555 010 9999");
  await page.getByLabel("Email", { exact: true }).fill("ada@example.com");
  await page.getByLabel("Note").fill("Private note");
  await expect(preview(page)).toHaveAttribute("data-state", "code");
  // Personal details are not written to the address while typing (location.search and hash).
  await page.waitForTimeout(600);
  expect(await addressState(page)).toEqual({ search: "", hash: "" });

  // Only Copy link writes them.
  await page.getByRole("button", { name: "Copy link" }).click();
  await expect.poll(async () => (await addressState(page)).hash).toContain("fn=Ada");
  expect((await addressState(page)).search).toBe("");
  await page.reload();
  await page.waitForFunction(() => !document.querySelector("astro-island[ssr]"));
  await expect(page.getByLabel("First name")).toHaveValue("Ada");
  await expect(page.getByLabel("Last name")).toHaveValue("Lovelace");
  await expect(preview(page)).toHaveAttribute("data-state", "code");
});

test("makes no request carrying user data while typing and downloading", async ({ page }) => {
  await openQr(page, PAGE);
  await expectNoUserDataRequests(page, async () => {
    await page.getByLabel("First name").fill("Private");
    await page.getByLabel("Phone", { exact: true }).fill("+1 555 010 1234");
    await expect(preview(page)).toHaveAttribute("data-state", "code");
    await downloadWith(page, "Download PNG");
    await downloadWith(page, "Download SVG");
  });
});

test("works by keyboard: fill the name, then download", async ({ page }) => {
  const problems = await openQr(page, PAGE);
  await page.getByLabel("First name").focus();
  await page.keyboard.type("Ada");
  await page.keyboard.press("Tab");
  await page.keyboard.type("Lovelace");
  await expect(preview(page)).toHaveAttribute("data-state", "code");
  await page.getByRole("button", { name: "Download SVG" }).focus();
  const download = page.waitForEvent("download");
  await page.keyboard.press("Enter");
  expect((await download).suggestedFilename()).toBe("qr-code-vcard.svg");
  expect(problems).toEqual([]);
});

test("fits a 360 px screen with no sideways page scroll", async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 800 });
  await openQr(page, PAGE);
  await page.getByLabel("First name").fill("Narrow");
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
  );
  expect(overflow).toBe(0);
  await expectNoAxeViolations(page);
});
