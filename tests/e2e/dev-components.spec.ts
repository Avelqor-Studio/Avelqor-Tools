/// <reference types="node" />
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import AxeBuilder from "@axe-core/playwright";
import { expect, type Page, test } from "@playwright/test";

// Runs in the `dev-pages` project against `astro dev`: /dev/components/ is never built.
const PREVIEW = "/dev/components/";

async function open(page: Page): Promise<string[]> {
  const problems: string[] = [];
  page.on("console", (message) => {
    if (["error", "warning"].includes(message.type())) problems.push(message.text());
  });
  page.on("pageerror", (error) => problems.push(error.message));
  await page.goto(PREVIEW);
  await page.waitForFunction(() => !document.querySelector("astro-island[ssr]"));
  return problems;
}

/** Accessible name of the focused element, the way the preview labels it. */
const focusedName = (page: Page): Promise<string> =>
  page.evaluate(() => {
    const el = document.activeElement as HTMLElement & { labels?: NodeListOf<HTMLLabelElement> };
    const label = el.getAttribute("aria-label") ?? el.labels?.[0]?.textContent ?? el.textContent;
    return (label ?? "").replace("*", "").trim();
  });

test("has no axe violations and hydrates without warnings", async ({ page }) => {
  const problems = await open(page);
  // The layout frames load lazily; load them so axe checks the BaseLayout one and both render.
  for (const frame of await page.locator("iframe[data-autosize]").all()) {
    await frame.scrollIntoViewIfNeeded();
    await expect(frame.contentFrame().getByRole("contentinfo")).toBeVisible();
  }
  // axe treats landmarks in all frames as one page, so two framed pages would repeat banner, main
  // and contentinfo. dev-tool-layout.spec.ts and dev-hub-layout.spec.ts run axe on the ToolLayout
  // and HubLayout pages themselves. Legacy mode runs one axe.run() in the page, which still checks
  // the same-origin home frame, instead of a run per frame merged in a new blank page: that took
  // 5–9 s under parallel load, against about 3 s. Only violations are reported in full (the
  // preview has ~2,500 passing nodes).
  const { violations } = await new AxeBuilder({ page })
    .exclude("astro-dev-toolbar")
    .exclude('iframe[src="/dev/tool-layout/"]')
    .exclude('iframe[src="/dev/hub-layout/"]')
    .options({ resultTypes: ["violations"] })
    .setLegacyMode(true)
    .analyze();
  expect(violations).toEqual([]);
  expect(problems).toEqual([]);
});

test("Tab moves through the controls in reading order, skipping disabled ones", async ({
  page,
}) => {
  await open(page);
  const buttons = (size: string) => [
    "primary",
    "secondary",
    "ghost",
    "Download",
    "Next",
    `Copy (${size})`,
    "Loading",
    "Link primary",
    "Link ghost",
  ];
  const expected = [
    ...buttons("md"),
    ...buttons("sm"),
    "Title",
    "Years",
    "Email",
    "Format",
    "Notes",
    "Foreground",
    "Keep metadata",
    "Accept the terms",
    "JPG",
    "Low",
    "Choose images",
    "Choose files (dragging)",
    "Choose files (loading)",
    "Choose files (errors)",
    "Add one",
    "Saving",
    "Name",
    "Validate name",
    "Volume",
  ];
  const order: string[] = [];
  for (const _ of expected) {
    await page.keyboard.press("Tab");
    order.push(await focusedName(page));
  }
  expect(order).toEqual(expected);
});

test("components keep the focus ring from base.css and win over base (layer order)", async ({
  page,
}) => {
  await open(page);
  // If `components` were declared before `base`, base `a { color }` would paint this label in
  // --ink instead of --on-accent (#ffffff in light).
  await expect(page.getByRole("link", { name: "Link primary" }).first()).toHaveCSS(
    "color",
    "rgb(255, 255, 255)",
  );
  const targets = [
    page.getByRole("button", { name: "Add one" }),
    page.getByRole("link", { name: "Link primary" }).first(),
    page.getByRole("textbox", { name: "Title" }),
    page.getByRole("checkbox", { name: "Keep metadata" }),
  ];
  for (const target of targets) {
    await target.focus();
    await page.keyboard.press("Shift+Tab");
    await page.keyboard.press("Tab");
    await expect(target).toBeFocused();
    await expect(target).toHaveCSS("outline-style", "solid");
    await expect(target).toHaveCSS("outline-width", "2px");
    await expect(target).toHaveCSS("outline-offset", "2px");
  }
});

test("Space and Enter activate a button; a loading button keeps focus and ignores them", async ({
  page,
}) => {
  await open(page);
  const add = page.getByRole("button", { name: "Add one" });
  await add.focus();
  await page.keyboard.press("Space");
  await page.keyboard.press("Enter");
  await expect(page.getByTestId("count")).toHaveText("Clicked 2 times");

  const saving = page.getByRole("button", { name: "Saving" });
  await expect(saving).toHaveAttribute("aria-busy", "true");
  await saving.focus();
  await page.keyboard.press("Space");
  await page.keyboard.press("Enter");
  await expect(saving).toBeFocused();
  await expect(page.getByTestId("busy-clicks")).toHaveText("Busy clicks: 0");

  await expect(page.getByRole("button", { name: "Disabled" }).first()).toBeDisabled();
});

test("Enter follows a link button", async ({ page }) => {
  await open(page);
  await page.getByRole("link", { name: "Link primary" }).first().focus();
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(/#fields-title$/);
});

test("arrow keys move the selection within a radio group", async ({ page }) => {
  await open(page);
  const group = page.getByRole("radiogroup", { name: "Output format" });
  await group.getByRole("radio", { name: "JPG" }).focus();
  await page.keyboard.press("ArrowDown");
  await expect(group.getByRole("radio", { name: "PNG" })).toBeChecked();
  await page.keyboard.press("ArrowRight");
  await expect(group.getByRole("radio", { name: "WebP" })).toBeChecked();
  await expect(group.getByRole("radio", { name: "WebP" })).toBeFocused();
});

test("an error is linked to its field and marks it invalid", async ({ page }) => {
  await open(page);
  const name = page.getByRole("textbox", { name: "Name" });
  await expect(name).not.toHaveAttribute("aria-invalid");
  await page.getByRole("button", { name: "Validate name" }).click();
  await expect(name).toHaveAttribute("aria-invalid", "true");
  await expect(name).toHaveAccessibleDescription(/Enter a name\./);
});

test("every control's target is at least 24x24 CSS px", async ({ page }) => {
  await open(page);
  const sizes = await page.evaluate(() => {
    const kind = (el: Element): string => {
      if (el.classList.contains("btn")) {
        const size = el.classList.contains("btn-sm") ? "sm" : "md";
        const iconOnly = el.classList.contains("btn-icon-only") ? " icon-only" : "";
        return `${el.tagName === "A" ? "link button" : "button"} ${size}${iconOnly}`;
      }
      return el instanceof HTMLInputElement ? `input ${el.type}` : el.tagName.toLowerCase();
    };
    const result: Record<string, { width: number; height: number }> = {};
    for (const el of document.querySelectorAll(
      "main :is(button, a.btn, input:not([aria-hidden='true']), select, textarea)",
    )) {
      const { width, height } = el.getBoundingClientRect();
      const key = kind(el);
      const seen = result[key];
      result[key] = {
        width: Math.min(seen?.width ?? width, width),
        height: Math.min(seen?.height ?? height, height),
      };
    }
    return result;
  });
  test
    .info()
    .annotations.push({ type: "target sizes (min w x h, px)", description: JSON.stringify(sizes) });
  console.log("Target sizes (smallest per kind):", sizes);
  expect(Object.keys(sizes).length).toBeGreaterThan(10);
  for (const [key, { width, height }] of Object.entries(sizes)) {
    expect.soft(width, `${key} width`).toBeGreaterThanOrEqual(24);
    expect.soft(height, `${key} height`).toBeGreaterThanOrEqual(24);
  }
});

test("dist/ ships no dev pages", () => {
  // `pnpm test:e2e` builds dist/ before Playwright starts.
  expect(existsSync("dist/index.html")).toBe(true);
  expect(existsSync("dist/dev")).toBe(false);
  const leaks: string[] = [];
  for (const entry of readdirSync("dist", { recursive: true, withFileTypes: true })) {
    if (!entry.isFile() || !/\.(?:html|xml|txt|json|js|css)$/.test(entry.name)) continue;
    const file = join(entry.parentPath, entry.name);
    const dev = /dev\/(?:components|fonts)|KeyboardDemo|DropzoneDemo|DropzoneStates/;
    if (dev.test(readFileSync(file, "utf8"))) leaks.push(file);
  }
  expect(leaks).toEqual([]);
});
