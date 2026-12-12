import type { Page } from "@playwright/test";
import { expect, test } from "./fixtures";
import { expectNoAxeViolations } from "./helpers/axe";

// Share and Install app, on the built site served by the Pages runtime.
// Real install prompts and share sheets are OS UI that no test can open, so the browser APIs are
// stubbed and the page's side of each contract is checked: what it calls, with what, what shows.

const IPHONE =
  "Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Mobile/15E148 Safari/604.1";
const FIREFOX = "Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:132.0) Gecko/20100101 Firefox/132.0";

type Win = typeof window & { __shared?: unknown[]; __copied?: string[]; __prompted?: number };

async function stubShare(page: Page, mode: "native" | "none") {
  await page.addInitScript((m) => {
    const w = window as Win;
    w.__shared = [];
    w.__copied = [];
    if (m === "native") {
      Object.defineProperty(navigator, "share", {
        configurable: true,
        value: async (data: unknown) => {
          w.__shared?.push(data);
        },
      });
    } else {
      Object.defineProperty(navigator, "share", { configurable: true, value: undefined });
    }
    Object.defineProperty(navigator, "clipboard", {
      configurable: true,
      value: {
        writeText: async (text: string) => {
          w.__copied?.push(text);
        },
      },
    });
  }, mode);
}

async function fireInstallPrompt(page: Page, outcome: "accepted" | "dismissed" | "throws") {
  await page.evaluate((o) => {
    const w = window as Win;
    w.__prompted = 0;
    const event = new Event("beforeinstallprompt", { cancelable: true }) as Event & {
      prompt: () => Promise<void>;
      userChoice: Promise<{ outcome: string }>;
    };
    event.prompt = async () => {
      (w.__prompted as number)++;
      if (o === "throws") throw new DOMException("not allowed", "NotAllowedError");
    };
    event.userChoice = Promise.resolve({ outcome: o === "accepted" ? "accepted" : "dismissed" });
    window.dispatchEvent(event);
  }, outcome);
}

const installButtons = (page: Page) => page.locator("[data-install]:visible");

test.describe("Share", () => {
  test.use({ viewport: { width: 1280, height: 800 } });

  test("hands the device share sheet the page URL without its fragment", async ({ page }) => {
    await stubShare(page, "native");
    await page.goto("/#secret=1");
    const share = page.getByRole("button", { name: "Share this page" });
    await expect(share).toBeVisible();
    await share.click();
    const shared = await page.evaluate(() => (window as Win).__shared);
    expect(shared).toHaveLength(1);
    const data = (shared as { url: string; title: string }[])[0];
    expect(data?.url).toMatch(/^https:\/\/[^/]+\/$/);
    expect(data?.url).not.toContain("#");
    expect(data?.title).toBeTruthy();
  });

  test("copies the link and says so where there is no share sheet", async ({ page }) => {
    await stubShare(page, "none");
    await page.goto("/#secret=1");
    await page.getByRole("button", { name: "Share this page" }).click();
    await expect(page.getByRole("status").filter({ hasText: "Link copied." })).toBeVisible();
    const copied = await page.evaluate(() => (window as Win).__copied);
    expect(copied).toEqual([expect.stringMatching(/^https:\/\/[^/]+\/$/)]);
  });

  test("shows the copy failure instead of staying silent", async ({ page }) => {
    await page.addInitScript(() => {
      Object.defineProperty(navigator, "share", { configurable: true, value: undefined });
      Object.defineProperty(navigator, "clipboard", {
        configurable: true,
        value: {
          writeText: async () => {
            throw new Error("denied");
          },
        },
      });
    });
    await page.goto("/");
    await page.getByRole("button", { name: "Share this page" }).click();
    await expect(page.getByRole("status").filter({ hasText: "could not be copied" })).toBeVisible();
  });

  test("closing the share sheet is not an error", async ({ page }) => {
    const errors: string[] = [];
    page.on("pageerror", (error) => errors.push(error.message));
    await page.addInitScript(() => {
      Object.defineProperty(navigator, "share", {
        configurable: true,
        value: async () => {
          throw new DOMException("closed", "AbortError");
        },
      });
    });
    await page.goto("/");
    await page.getByRole("button", { name: "Share this page" }).click();
    await page.waitForTimeout(200);
    expect(errors).toEqual([]);
  });

  test("is a keyboard-reachable control that reserves its space before it works", async ({
    page,
  }) => {
    await page.goto("/");
    const share = page.getByRole("button", { name: "Share this page" });
    await expect(share).toBeVisible();
    const box = await share.boundingBox();
    expect(box?.width).toBeGreaterThanOrEqual(44);
    expect(box?.height).toBeGreaterThanOrEqual(44);
    await share.focus();
    await expect(share).toBeFocused();
  });
});

test.describe("Install app, Chromium prompt", () => {
  test.use({ viewport: { width: 1280, height: 800 } });
  // WebKit shows the Safari steps instead; those are covered by the iPhone block.
  test.skip(({ browserName }) => browserName !== "chromium", "Chromium install prompt");

  test("stays hidden until the browser offers installation, then asks the browser", async ({
    page,
  }) => {
    await page.goto("/");
    await expect(page.getByRole("button", { name: "Share this page" })).toBeVisible();
    // A Chromium user agent alone shows no button: only a held prompt does.
    await page.waitForTimeout(300);
    await expect(installButtons(page)).toHaveCount(0);
    await fireInstallPrompt(page, "accepted");
    const button = installButtons(page).first();
    await expect(button).toBeVisible();
    await button.click();
    await expect.poll(() => page.evaluate(() => (window as Win).__prompted)).toBe(1);
    await expect(installButtons(page)).toHaveCount(0);
    await expect(page.locator("[data-install-dialog]")).not.toHaveAttribute("open", "");
  });

  test("a dismissed prompt hides the button until the browser offers again", async ({ page }) => {
    await page.goto("/");
    await expect(page.getByRole("button", { name: "Share this page" })).toBeVisible();
    await fireInstallPrompt(page, "dismissed");
    await installButtons(page).first().click();
    await expect.poll(() => page.evaluate(() => (window as Win).__prompted)).toBe(1);
    await expect(installButtons(page)).toHaveCount(0);
    await expect(page.locator("[data-install-dialog]")).not.toHaveAttribute("open", "");
    await fireInstallPrompt(page, "dismissed");
    await expect(installButtons(page).first()).toBeVisible();
  });

  test("a prompt that cannot be shown falls back to the browser menu steps", async ({ page }) => {
    await page.goto("/");
    await expect(page.getByRole("button", { name: "Share this page" })).toBeVisible();
    await fireInstallPrompt(page, "throws");
    await installButtons(page).first().click();
    const dialog = page.getByRole("dialog", { name: "Install Avelqor Tools" });
    await expect(dialog).toBeVisible();
    await expect(dialog.getByText(/^Select the install icon in the address bar/)).toBeVisible();
    await expect(dialog.getByText("Scroll down and choose Add to Home Screen.")).toBeHidden();
  });

  test("hides after the app is installed and confirms it", async ({ page }) => {
    await page.goto("/");
    await expect(page.getByRole("button", { name: "Share this page" })).toBeVisible();
    await fireInstallPrompt(page, "accepted");
    await expect(installButtons(page).first()).toBeVisible();
    await page.evaluate(() => window.dispatchEvent(new Event("appinstalled")));
    await expect(installButtons(page)).toHaveCount(0);
    await expect(page.getByRole("status").filter({ hasText: "App installed." })).toBeVisible();
  });
});

test.describe("Install app, already installed", () => {
  test.use({ viewport: { width: 1280, height: 800 } });

  test("is hidden when the site runs as an installed app", async ({ page }) => {
    await page.addInitScript(() => {
      const original = window.matchMedia.bind(window);
      window.matchMedia = (query: string) =>
        query.includes("display-mode: standalone")
          ? ({
              matches: true,
              media: query,
              addEventListener() {},
              removeEventListener() {},
            } as unknown as MediaQueryList)
          : original(query);
    });
    await page.goto("/");
    await expect(page.getByRole("button", { name: "Share this page" })).toBeVisible();
    await fireInstallPrompt(page, "accepted");
    await page.waitForTimeout(300);
    await expect(installButtons(page)).toHaveCount(0);
  });
});

test.describe("Install app, Firefox", () => {
  test.use({ userAgent: FIREFOX, viewport: { width: 1280, height: 800 } });

  test("offers no install button, which it cannot do anything for", async ({ page }) => {
    await page.goto("/");
    await expect(page.getByRole("button", { name: "Share this page" })).toBeVisible();
    await page.waitForTimeout(300);
    await expect(installButtons(page)).toHaveCount(0);
  });
});

test.describe("Install app, in-app browsers", () => {
  const FACEBOOK_IPHONE =
    "Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 [FBAN/FBIOS;FBAV/485.0.0.40.104;FBSN/iOS;FBSV/17.5]";
  test.use({ userAgent: FACEBOOK_IPHONE, viewport: { width: 390, height: 844 } });

  test("offers no install button, even when a prompt event arrives", async ({ page }) => {
    await page.goto("/");
    // app-actions.ts has run once Share is no longer pending (the header icon is hidden on phones).
    await expect(page.locator("[data-share-page]:not([data-pending])").first()).toBeAttached();
    await fireInstallPrompt(page, "accepted");
    await page.waitForTimeout(300);
    await expect(page.locator("[data-install]:not([hidden])")).toHaveCount(0);
  });
});

// Showing the button must not move the footer bar. The user agent has no install route of
// its own, so the button appears only when the (stubbed) prompt arrives, in every engine.
test.describe("Install app, revealing it", () => {
  test.use({ userAgent: FIREFOX });

  for (const width of [360, 480, 1280]) {
    test(`moves nothing in the footer bar at ${width}px`, async ({ page, browserName }) => {
      await page.setViewportSize({ width, height: 800 });
      await page.goto("/licenses/");
      await expect(page.locator("[data-share-page]:not([data-pending])").first()).toBeAttached();
      const footer = page.locator("footer .bar-row");
      await footer.scrollIntoViewIfNeeded();
      const boxes = () =>
        footer.evaluate((row) =>
          [...row.querySelectorAll(".copyright, .bar-end > *")].map((node) => {
            const { x, y, width: w, height: h } = node.getBoundingClientRect();
            return [x, y, w, h].map(Math.round);
          }),
        );
      const before = await boxes();
      if (browserName === "chromium") {
        await page.evaluate(() => {
          const w = window as typeof window & { __shift?: number };
          w.__shift = 0;
          new PerformanceObserver((list) => {
            for (const entry of list.getEntries()) {
              w.__shift = (w.__shift ?? 0) + (entry as unknown as { value: number }).value;
            }
          }).observe({ type: "layout-shift" });
        });
      }
      await fireInstallPrompt(page, "accepted");
      await expect(page.locator("footer [data-install]")).toBeVisible();
      expect(await boxes()).toEqual(before);
      if (browserName === "chromium") {
        await page.waitForTimeout(100);
        const shift = await page.evaluate(
          () => (window as typeof window & { __shift?: number }).__shift,
        );
        expect(shift).toBe(0);
      }
    });
  }
});

test.describe("Install app, iPhone", () => {
  test.use({
    userAgent: IPHONE,
    viewport: { width: 390, height: 844 },
    hasTouch: true,
    isMobile: true,
  });

  test("lists the Add to Home Screen steps in a dialog that returns focus", async ({ page }) => {
    await page.goto("/");
    await page.getByRole("button", { name: "Menu" }).click();
    const sheet = page.locator("#site-nav");
    await expect(sheet.getByRole("button", { name: "Share" })).toBeVisible();
    const install = sheet.getByRole("button", { name: "Install app" });
    await expect(install).toBeVisible();
    await install.click();
    const dialog = page.getByRole("dialog", { name: "Install Avelqor Tools" });
    await expect(dialog).toBeVisible();
    await expect(dialog.getByText("Scroll down and choose Add to Home Screen.")).toBeVisible();
    await expect(dialog.getByText(/^Select the install icon in the address bar/)).toBeHidden();
    await expectNoAxeViolations(page, { targetSize: true });
    await page.keyboard.press("Escape");
    await expect(dialog).toBeHidden();
  });

  test("the Close button shuts the dialog", async ({ page }) => {
    await page.goto("/");
    await page.getByRole("button", { name: "Menu" }).click();
    await page.locator("#site-nav").getByRole("button", { name: "Install app" }).click();
    const dialog = page.getByRole("dialog", { name: "Install Avelqor Tools" });
    await dialog.getByRole("button", { name: "Close" }).click();
    await expect(dialog).toBeHidden();
  });

  test("the footer offers the same Install button", async ({ page }) => {
    await page.goto("/");
    const footerInstall = page.locator("footer").getByRole("button", { name: "Install app" });
    await expect(footerInstall).toBeVisible();
  });
});

test.describe("Placement and layout", () => {
  // Below 48rem the navigation is in the Menu sheet; from 48rem it sits in the bar, which must
  // fit without squeezing the logo below its 160 px minimum.
  test("the header shows the Menu button and does not overflow at 767px", async ({ page }) => {
    await page.setViewportSize({ width: 767, height: 800 });
    await page.goto("/");
    await expect(page.locator(".site-header .menu-button")).toBeVisible();
    await expect(page.locator(".site-header .nav-list")).toBeHidden();
    const overflow = await page.evaluate(() => {
      const header = document.querySelector(".site-header .inner") as HTMLElement;
      return header.scrollWidth - header.clientWidth;
    });
    expect(overflow).toBeLessThanOrEqual(0);
  });

  test("the Arabic header does not overflow at 768px", async ({ page }) => {
    await page.setViewportSize({ width: 768, height: 800 });
    await page.goto("/ar/");
    await page.evaluate(() => document.fonts.ready);
    const overflow = await page.evaluate(() => {
      const header = document.querySelector(".site-header .inner") as HTMLElement;
      return header.scrollWidth - header.clientWidth;
    });
    expect(overflow).toBeLessThanOrEqual(0);
  });

  for (const width of [768, 1023, 1024, 1280, 1440]) {
    test(`the header does not overflow at ${width}px with the Share button`, async ({ page }) => {
      await page.setViewportSize({ width, height: 800 });
      await page.goto("/");
      await page.evaluate(() => document.fonts.ready);
      await expect(page.getByRole("button", { name: "Share this page" })).toBeVisible();
      const { overflow, logo } = await page.evaluate(() => {
        const header = document.querySelector(".site-header .inner") as HTMLElement;
        const home = header.querySelector(".home") as HTMLElement;
        return {
          overflow: header.scrollWidth - header.clientWidth,
          logo: home.getBoundingClientRect().width,
        };
      });
      expect(overflow).toBeLessThanOrEqual(0);
      expect(logo).toBeGreaterThanOrEqual(160);
      const noPageScroll = await page.evaluate(
        () => document.documentElement.scrollWidth <= document.documentElement.clientWidth,
      );
      expect(noPageScroll).toBe(true);
    });
  }

  test("has no axe violations on desktop with the new controls", async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto("/");
    await expect(page.getByRole("button", { name: "Share this page" })).toBeVisible();
    await expectNoAxeViolations(page, { targetSize: true });
  });
});

test.describe("Manifest", () => {
  test("is an installable web app manifest served as one", async ({ request }) => {
    const response = await request.get("/site.webmanifest");
    expect(response.status()).toBe(200);
    expect(response.headers()["content-type"]).toContain("manifest");
    const manifest = (await response.json()) as Record<string, unknown>;
    expect(manifest["display"]).toBe("standalone");
    expect(manifest["id"]).toBe("/");
    expect(manifest["start_url"]).toBe("/");
  });
});
