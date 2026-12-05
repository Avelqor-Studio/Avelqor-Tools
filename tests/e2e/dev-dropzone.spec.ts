/// <reference types="node" />
import AxeBuilder from "@axe-core/playwright";
import { expect, type JSHandle, type Page, test } from "@playwright/test";

// Runs in the `dev-pages` project against `astro dev`, on the demo from _DropzoneDemo.svelte:
// PNG or JPEG, up to 3 files of 100 kB per add, with a magic-byte check.
const PREVIEW = "/dev/components/";

interface FakeFile {
  name: string;
  type: string;
  bytes: number[];
}

const png = (name: string, size = 16): FakeFile => ({
  name,
  type: "image/png",
  bytes: [0x89, 0x50, 0x4e, 0x47, ...new Array<number>(size - 4).fill(0)],
});
const jpeg = (name: string): FakeFile => ({
  name,
  type: "image/jpeg",
  bytes: [0xff, 0xd8, 0xff, 0xe0, 0, 0, 0, 0],
});
const forChooser = ({ name, type, bytes }: FakeFile) => ({
  name,
  mimeType: type,
  buffer: Buffer.from(bytes),
});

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

const button = (page: Page) => page.getByRole("button", { name: "Choose images" });
const zone = (page: Page) => page.getByRole("group", { name: "Choose images" });
const status = (page: Page) => page.locator(".dropzone").first().locator('[aria-live="polite"]');
const accepted = (page: Page) => page.getByTestId("accepted");

const transfer = (page: Page, files: FakeFile[]): Promise<JSHandle<DataTransfer>> =>
  page.evaluateHandle((list) => {
    const data = new DataTransfer();
    for (const { name, type, bytes } of list) {
      data.items.add(new File([new Uint8Array(bytes)], name, { type }));
    }
    return data;
  }, files);

/** Dispatches a paste carrying `files` on the focused element, as Ctrl+V would. */
async function paste(page: Page, files: FakeFile[]): Promise<void> {
  const data = await transfer(page, files);
  await page.evaluate((clipboardData) => {
    const event = new ClipboardEvent("paste", { clipboardData, bubbles: true, cancelable: true });
    (document.activeElement ?? document.body).dispatchEvent(event);
  }, data);
}

async function pick(page: Page, files: FakeFile[]): Promise<void> {
  const chooser = page.waitForEvent("filechooser");
  await button(page).click();
  await (await chooser).setFiles(files.map(forChooser));
}

test("has no axe violations, idle and with rejections, and hydrates without warnings", async ({
  page,
}) => {
  const problems = await open(page);
  // The dropzone section only: the full-page scan (with the layout frame) is in
  // dev-components.spec.ts and is too slow to repeat here.
  const axe = () =>
    new AxeBuilder({ page }).include('section[aria-labelledby="dropzone-title"]').analyze();
  expect((await axe()).violations).toEqual([]);
  await pick(page, [
    png("a.png"),
    { name: "b.gif", type: "image/gif", bytes: [0x47, 0x49, 0x46, 0x38] },
  ]);
  await expect(status(page).getByRole("listitem")).toHaveCount(1);
  expect((await axe()).violations).toEqual([]);
  expect(problems).toEqual([]);
});

test("the button opens the file picker by mouse and by keyboard", async ({ page }) => {
  await open(page);
  await pick(page, [png("a.png"), jpeg("b.jpg")]);
  await expect(accepted(page)).toHaveText("Accepted: a.png, b.jpg");
  await expect(status(page)).toHaveText("Added 2 files.");

  const chooser = page.waitForEvent("filechooser");
  await button(page).focus();
  await page.keyboard.press("Enter");
  const fileChooser = await chooser;
  expect(fileChooser.isMultiple()).toBe(true);
  await fileChooser.setFiles([forChooser(png("c.png"))]);
  await expect(accepted(page)).toHaveText("Accepted: c.png");
  await expect(status(page)).toHaveText("Added 1 file.");
});

test("dropping files shows a drag-over state without layout shift and adds them", async ({
  page,
}) => {
  await open(page);
  const target = zone(page);
  const before = await target.boundingBox();
  const data = await transfer(page, [png("dropped.png")]);
  await target.dispatchEvent("dragenter", { dataTransfer: data });
  await target.dispatchEvent("dragover", { dataTransfer: data });
  await expect(target).toHaveClass(/zone-dragging/);
  await expect(target).toHaveCSS("border-top-style", "solid");
  expect(await target.boundingBox()).toEqual(before);

  await target.dispatchEvent("dragleave", { dataTransfer: data });
  await expect(target).not.toHaveClass(/zone-dragging/);

  await target.dispatchEvent("dragenter", { dataTransfer: data });
  await target.dispatchEvent("drop", { dataTransfer: data });
  await expect(target).not.toHaveClass(/zone-dragging/);
  await expect(accepted(page)).toHaveText("Accepted: dropped.png");
  await expect(status(page)).toHaveText("Added 1 file.");
});

test("paste adds files only while the button or the zone has focus", async ({ page }) => {
  await open(page);
  await page.getByRole("button", { name: "Add one" }).focus();
  await paste(page, [png("elsewhere.png")]);
  await page.locator("body").focus();
  await paste(page, [png("body.png")]);
  await expect(accepted(page)).toHaveText("Accepted: none");

  await button(page).focus();
  await paste(page, [png("button.png")]);
  await expect(accepted(page)).toHaveText("Accepted: button.png");

  await zone(page).locator(".hint").click();
  await expect(zone(page)).toBeFocused();
  await paste(page, [jpeg("zone.jpg")]);
  await expect(accepted(page)).toHaveText("Accepted: zone.jpg");
});

test("each rejected file gets a specific message, inline and announced", async ({ page }) => {
  await open(page);
  const fake: FakeFile = { name: "fake.png", type: "image/png", bytes: [0x3c, 0x68, 0x74, 0x6d] };
  await pick(page, [
    png("ok1.png"),
    { name: "notes.gif", type: "image/gif", bytes: [0x47, 0x49, 0x46, 0x38] },
    png("big.png", 150_000),
    fake,
    jpeg("ok2.jpg"),
    png("extra1.png"),
    png("extra2.png"),
  ]);
  const messages = [
    "notes.gif was not added: choose a file in PNG, JPG or JPEG format.",
    "big.png was not added: it is 150 kB, over the 100 kB limit.",
    "fake.png was not added: its contents are not in PNG, JPG or JPEG format. It may be renamed or damaged.",
    "extra1.png was not added: add up to 3 files at a time.",
    "extra2.png was not added: add up to 3 files at a time.",
  ];
  // fake.png was kept for the count, then failed its signature; extra1.png does not replace it.
  await expect(accepted(page)).toHaveText("Accepted: ok1.png, ok2.jpg");
  await expect(status(page).locator(".added")).toHaveText("Added 2 files.");
  await expect(status(page).getByRole("listitem")).toHaveText(messages);
  await expect(button(page)).toHaveAccessibleDescription(new RegExp(messages[0] ?? ""));

  // Only rejections: the summary goes away, and a repeat is announced again.
  await pick(page, [{ name: "x.webp", type: "image/webp", bytes: [0x52, 0x49, 0x46, 0x46] }]);
  await expect(status(page)).toHaveText(
    "x.webp was not added: choose a file in PNG, JPG or JPEG format.",
  );
  await expect(accepted(page)).toHaveText("Accepted: ok1.png, ok2.jpg");
});

test("a disabled dropzone ignores drop and paste", async ({ page }) => {
  await open(page);
  const disabled = page.getByRole("button", { name: "Choose files (disabled)" });
  await expect(disabled).toBeDisabled();
  const target = page.getByRole("group", { name: "Choose files (disabled)" });
  const data = await transfer(page, [png("a.png")]);
  await target.dispatchEvent("dragenter", { dataTransfer: data });
  await expect(target).not.toHaveClass(/zone-dragging/);
  await target.dispatchEvent("drop", { dataTransfer: data });
  await target.locator(".hint").click();
  await paste(page, [png("b.png")]);
  await expect(page.locator(".dropzone").nth(1).locator('[aria-live="polite"]')).toHaveText("");
});

/** WCAG 2 contrast ratio of two opaque `rgb(r, g, b)` colors. */
function contrast(a: string, b: string): number {
  const luminance = (color: string) => {
    const [r = 0, g = 0, bl = 0] = (color.match(/\d+(\.\d+)?/g) ?? []).map(Number).map((c) => {
      const s = c / 255;
      return s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
    });
    return 0.2126 * r + 0.7152 * g + 0.0722 * bl;
  };
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x) as [number, number];
  return (hi + 0.05) / (lo + 0.05);
}

for (const colorScheme of ["light", "dark"] as const) {
  test(`a disabled zone mutes its on-device line, same size, 4.5:1 and axe clean (${colorScheme})`, async ({
    page,
  }) => {
    await page.emulateMedia({ colorScheme });
    await open(page);
    const line = (name: string) =>
      page.getByRole("group", { name }).getByText("Processed on your device. Never uploaded.");
    const style = (name: string) =>
      line(name).evaluate((element) => {
        const { color } = getComputedStyle(element);
        const zone = element.closest(".zone") ?? element;
        const icon = element.querySelector("svg");
        const { width, height } = element.getBoundingClientRect();
        const token = (name: string) => {
          const probe = document.createElement("span");
          probe.style.color = `var(${name})`;
          zone.append(probe);
          const value = getComputedStyle(probe).color;
          probe.remove();
          return value;
        };
        return {
          color,
          icon: icon ? getComputedStyle(icon).color : "",
          background: getComputedStyle(zone).backgroundColor,
          width,
          height,
          ink: token("--ink"),
          muted: token("--muted"),
        };
      });
    const enabled = await style("Choose images");
    const disabled = await style("Choose files (disabled)");
    expect(enabled.color).toBe(enabled.ink);
    expect(disabled.color).toBe(disabled.muted);
    expect(disabled.icon).toBe(disabled.color); // the Lock stays on currentColor
    expect([disabled.width, disabled.height]).toEqual([enabled.width, enabled.height]);
    const ratio = contrast(disabled.color, disabled.background);
    test.info().annotations.push({
      type: "contrast",
      description: `${colorScheme}: ${disabled.color} on ${disabled.background} = ${ratio.toFixed(2)}:1`,
    });
    expect(ratio).toBeGreaterThanOrEqual(4.5);
    const { violations } = await new AxeBuilder({ page })
      .include('section[aria-labelledby="dropzone-title"]')
      .analyze();
    expect(violations).toEqual([]);
  });
}
