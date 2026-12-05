import type { Page } from "@playwright/test";
import { expectNoAxeViolations } from "./helpers/axe";
import { expect, test } from "./helpers/fixtures";
import { expectNoUserDataRequests } from "./helpers/network";
import { addressState, bytesOf, decodeQr, downloadWith, expectScans, openQr } from "./helpers/qr";

// The QR code generator's built page, served by the Pages runtime with _headers applied.
// Every content type produces a PNG and an SVG that a decoder reads back to the same payload; the
// rest covers sections, validation, scannability warnings, the share link, the network check
//, axe in both themes, keyboard use and a 360 px screen. No Arabic page yet.
const PAGE = "/qr-code-generator/";

const preview = (page: Page) => page.locator(".preview");
const type = (page: Page, name: string) => page.getByRole("radio", { name, exact: true }).check();

test("shows the tool page: sections, empty state, no violations", async ({
  page,
  cspViolations,
}) => {
  const problems = await openQr(page, PAGE);

  // Title and H1 from the content file.
  await expect(page).toHaveTitle("Free QR Code Generator – No Sign-Up, Never Expires");
  await expect(page.getByRole("heading", { level: 1, name: "QR Code Generator" })).toBeVisible();
  await expect(page.getByRole("heading", { level: 2, name: "How it works" })).toBeVisible();
  await expect(
    page.getByRole("heading", { level: 2, name: "Frequently asked questions" }),
  ).toBeVisible();

  // An empty form shows an empty state, not a placeholder code.
  await expect(preview(page)).toHaveAttribute("data-state", "empty");
  await expect(preview(page)).toContainText("Fill in the details and your QR code appears here.");
  await expect(preview(page).locator("svg")).toHaveCount(0);

  // The worked example is filled at build time from the encoder.
  const example = page.locator('[data-section="worked-example"]');
  await expect(example).toContainText("https://example.com/menu");
  await expect(page.locator("main")).not.toContainText("{{");

  await expectNoAxeViolations(page);
  await page.emulateMedia({ colorScheme: "dark" });
  await expectNoAxeViolations(page);
  expect(cspViolations).toEqual([]);
  expect(problems).toEqual([]);
});

// One test per content type, each with its own page: nine types in one test summed the downloads
// and in-browser decodes past the 30 s limit on a loaded runner. The assertions are the same for
// every type: the download decodes to the payload (the PNG for all, the SVG too for links and text).
const TYPES: {
  readonly name: string;
  readonly fill: (page: Page) => Promise<void>;
  readonly payload: string;
  readonly formats: readonly ("png" | "svg")[];
}[] = [
  {
    name: "Website link",
    fill: async (page) => {
      await page.getByLabel("Website address").fill("example.com/a?b=1");
    },
    payload: "https://example.com/a?b=1",
    formats: ["png", "svg"],
  },
  {
    name: "Plain text",
    fill: async (page) => {
      await type(page, "Plain text");
      await page.locator("textarea").fill("Hello مرحبا 👋");
    },
    payload: "Hello مرحبا 👋",
    formats: ["png", "svg"],
  },
  {
    name: "Email",
    fill: async (page) => {
      await type(page, "Email");
      await page.getByLabel("Email address").fill("ada@example.com");
      await page.getByLabel("Subject (optional)").fill("Hi there");
    },
    payload: "mailto:ada@example.com?subject=Hi%20there",
    formats: ["png"],
  },
  {
    name: "Phone number",
    fill: async (page) => {
      await type(page, "Phone number");
      await page.getByRole("textbox", { name: "Phone number" }).fill("+1 555 010 9999");
    },
    payload: "tel:+15550109999",
    formats: ["png"],
  },
  {
    name: "Text message",
    fill: async (page) => {
      await type(page, "Text message");
      await page.getByRole("textbox", { name: "Phone number" }).fill("+1 555 010 9999");
      await page.getByLabel("Message (optional)").fill("Hello: world");
    },
    payload: "SMSTO:+15550109999:Hello: world",
    formats: ["png"],
  },
  {
    name: "WhatsApp message",
    fill: async (page) => {
      await type(page, "WhatsApp message");
      await page.getByLabel("WhatsApp number").fill("+44 7700 900123");
    },
    payload: "https://wa.me/447700900123",
    formats: ["png"],
  },
  {
    name: "Location",
    fill: async (page) => {
      await type(page, "Location");
      await page.getByLabel("Latitude").fill("51.5007");
      await page.getByLabel("Longitude").fill("-0.1246");
    },
    payload: "geo:51.5007,-0.1246",
    formats: ["png"],
  },
  {
    name: "WiFi network",
    fill: async (page) => {
      await type(page, "WiFi network");
      await page.getByLabel("Network name (SSID)").fill("Home");
      await page.getByLabel("Password").fill("correct horse");
    },
    payload: "WIFI:T:WPA;S:Home;P:correct horse;H:false;;",
    formats: ["png"],
  },
  {
    name: "Contact card",
    fill: async (page) => {
      await type(page, "Contact card");
      await page.getByLabel("First name").fill("Ada");
    },
    payload: "BEGIN:VCARD\r\nVERSION:3.0\r\nN:;Ada;;;\r\nFN:Ada\r\nEND:VCARD\r\n",
    formats: ["png"],
  },
];

test.describe("every content type makes a download that scans back to its payload", () => {
  for (const { name, fill, payload, formats } of TYPES) {
    test(name, async ({ page }) => {
      const problems = await openQr(page, PAGE);
      await fill(page);
      await expect(preview(page)).toHaveAttribute("data-state", "code");
      await expectScans(page, payload, formats);
      expect(problems).toEqual([]);
    });
  }
});

test("reports missing and invalid values and saves nothing until the code is valid", async ({
  page,
}) => {
  const problems = await openQr(page, PAGE);

  // Pressing a download with nothing entered explains why there is no file.
  await page.getByRole("button", { name: "Download PNG" }).click();
  await expect(page.getByLabel("Website address")).toHaveAttribute("aria-invalid", "true");
  await expect(page.getByText("Fill this in.")).toBeVisible();
  await expect(page.locator("[data-announcer]")).toContainText("Fill in the details");

  // A value that is not a web address is reported while typing, without pressing anything.
  await page.getByLabel("Website address").fill("not a link");
  await expect(page.getByText("This is not valid. Check it and try again.")).toBeVisible();
  await expect(preview(page)).toHaveAttribute("data-state", "empty");
  await expect(preview(page)).toContainText("Fix the highlighted fields");

  await page.getByLabel("Website address").fill("example.org");
  await expect(preview(page)).toHaveAttribute("data-state", "code");
  await expect(page.getByLabel("Website address")).not.toHaveAttribute("aria-invalid", "true");

  // Too much data for one code.
  await type(page, "Plain text");
  await page.locator("textarea").fill("x".repeat(1999));
  await expect(preview(page)).toHaveAttribute("data-state", "code");
  await page.locator("summary", { hasText: "Colors, shapes and logo" }).click();
  await page.getByRole("radio", { name: "High" }).check();
  await expect(preview(page)).toHaveAttribute("data-state", "empty");
  await expect(preview(page)).toContainText("too much data for one QR code");
  expect(problems).toEqual([]);
});

test("warns when the colors would not scan, before the download", async ({ page }) => {
  const problems = await openQr(page, PAGE);
  await page.getByLabel("Website address").fill("example.com");
  await expect(page.locator(".notes li")).toHaveCount(0);

  await page.locator("summary", { hasText: "Colors, shapes and logo" }).click();
  await page.getByLabel("Background color").fill("#101010");
  await page.getByLabel("Code color").fill("#f4f4a0");
  await expect(page.locator(".notes")).toContainText("lighter than its background");

  await page.getByLabel("Background color").fill("#ffffff");
  await page.getByLabel("Code color").fill("#999999");
  await expect(page.locator(".notes")).toContainText("too close");

  await page.getByLabel("Code color").fill("#000000");
  await page.getByLabel("Quiet zone (modules)").fill("1");
  await expect(page.locator(".notes")).toContainText("quiet zone is under 4 modules");

  // The warning does not block: the file is still saved.
  await expectScans(page, "https://example.com", ["svg"]);
  expect(problems).toEqual([]);
});

test("the share link restores the code and the options", async ({ page }) => {
  await openQr(page, PAGE);
  await page.getByLabel("Website address").fill("example.com/share");
  await page.locator("summary", { hasText: "Colors, shapes and logo" }).click();
  await page.getByLabel("Quiet zone (modules)").fill("6");
  await expect(preview(page)).toHaveAttribute("data-state", "code");
  // Typing writes nothing to the address; Copy link does.
  expect(await addressState(page)).toEqual({ search: "", hash: "" });
  await page.getByRole("button", { name: "Copy link" }).click();
  await expect.poll(async () => (await addressState(page)).hash).toMatch(/u=example\.com%2Fshare/);
  expect((await addressState(page)).hash).toContain("qz=6");
  expect((await addressState(page)).search).toBe("");

  // A later edit removes the link, so the address never describes an older code.
  await page.getByLabel("Website address").fill("example.com/changed");
  await expect.poll(async () => (await addressState(page)).hash).toBe("");
  await page.getByLabel("Website address").fill("example.com/share");
  await page.getByRole("button", { name: "Copy link" }).click();
  await expect.poll(async () => (await addressState(page)).hash).toContain("u=example.com%2Fshare");

  await page.reload();
  await page.waitForFunction(() => !document.querySelector("astro-island[ssr]"));
  await expect(page.getByLabel("Website address")).toHaveValue("example.com/share");
  await page.locator("summary", { hasText: "Colors, shapes and logo" }).click();
  await expect(page.getByLabel("Quiet zone (modules)")).toHaveValue("6");
  await expect(preview(page)).toHaveAttribute("data-state", "code");

  await page.getByRole("button", { name: "Reset" }).click();
  await expect(page.getByLabel("Website address")).toHaveValue("");
  await expect(preview(page)).toHaveAttribute("data-state", "empty");
});

test("makes no request carrying user data while typing and downloading", async ({ page }) => {
  await openQr(page, PAGE);
  await expectNoUserDataRequests(page, async () => {
    await page.getByLabel("Website address").fill("https://example.com/private?token=abc123");
    await expect(preview(page)).toHaveAttribute("data-state", "code");
    await downloadWith(page, "Download PNG");
    await downloadWith(page, "Download SVG");
    await page.getByRole("button", { name: "Copy link" }).click();
  });
});

test("works by keyboard: choose a type, fill, download", async ({ page }) => {
  const problems = await openQr(page, PAGE);
  await page.getByRole("radio", { name: "Website link" }).focus();
  await page.keyboard.press("ArrowDown");
  await expect(page.getByRole("radio", { name: "Plain text" })).toBeChecked();
  await page.keyboard.press("Tab");
  await expect(page.locator("textarea")).toBeFocused();
  await page.keyboard.type("keyboard only");
  await expect(preview(page)).toHaveAttribute("data-state", "code");

  const download = page.waitForEvent("download");
  await page.getByRole("button", { name: "Download SVG" }).focus();
  await page.keyboard.press("Enter");
  expect((await download).suggestedFilename()).toBe("qr-code-text.svg");
  await expect(page.locator("[data-announcer]")).toContainText("Download started");
  expect(problems).toEqual([]);
});

test("fits a 360 px screen with no sideways page scroll", async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 800 });
  await openQr(page, PAGE);
  await page.getByLabel("Website address").fill("example.com");
  await page.locator("summary", { hasText: "Colors, shapes and logo" }).click();
  await type(page, "Contact card");
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
  );
  expect(overflow).toBe(0);
  await expectNoAxeViolations(page);
});

test("the PNG is exactly the chosen size and a 4096 px export does not block the page", async ({
  page,
}) => {
  await openQr(page, PAGE);
  await page.getByLabel("Website address").fill("example.com/size");
  await expect(preview(page)).toHaveAttribute("data-state", "code");
  // Long tasks (Chromium only; WebKit does not report them) during the exports.
  await page.evaluate(() => {
    const w = window as unknown as { __long: number[] };
    w.__long = [];
    try {
      new PerformanceObserver((list) => {
        for (const entry of list.getEntries()) w.__long.push(entry.duration);
      }).observe({ entryTypes: ["longtask"] });
    } catch {
      // Not supported: nothing to measure.
    }
  });
  for (const size of [256, 512, 1024, 2048, 4096]) {
    await page.getByRole("radio", { name: String(size), exact: true }).check();
    const png = await bytesOf(await downloadWith(page, "Download PNG"));
    expect(png.readUInt32BE(16)).toBe(size);
    expect(png.readUInt32BE(20)).toBe(size);
    expect(await decodeQr(page, png, "image/png")).toBe("https://example.com/size");
  }
  const longest = await page.evaluate(() =>
    Math.max(0, ...(window as unknown as { __long: number[] }).__long),
  );
  console.log(`longest long task during the exports: ${Math.round(longest)} ms`);
  expect(longest).toBeLessThan(500);
});

test("a download that cannot be made says why: too much data, not unhighlighted fields", async ({
  page,
}) => {
  await openQr(page, PAGE);
  await type(page, "Plain text");
  await page.locator("textarea").fill("x".repeat(2000));
  await page.locator("summary", { hasText: "Colors, shapes and logo" }).click();
  await page.getByRole("radio", { name: "High" }).check();
  await page.getByRole("button", { name: "Download PNG" }).click();
  await expect(page.locator("[data-announcer]")).toContainText("too much data for one QR code");
  await expect(page.locator("[data-announcer]")).not.toContainText("Fix the highlighted");
});
