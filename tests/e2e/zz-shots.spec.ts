import { test } from "./helpers/fixtures";

const OUT = "C:/Users/Suley/AppData/Local/Temp/claude/s/640724784446/scratchpad/shots";
for (const w of [768, 1024, 1280])
  test(`bar ${w}`, async ({ page }) => {
    await page.setViewportSize({ width: w, height: 900 });
    await page.goto("/finance/");
    await page.evaluate(() => document.fonts.ready);
    const over = await page.evaluate(() => {
      const i = document.querySelector(".site-header .inner") as HTMLElement;
      return i.scrollWidth - i.clientWidth;
    });
    console.log("OVER", w, over);
    await page.locator(".site-header").screenshot({ path: `${OUT}/n-header-${w}.png` });
    await page.locator(".tools-menu > summary").click();
    await page.waitForTimeout(400);
    await page.screenshot({ path: `${OUT}/n-mega-${w}.png` });
  });
test("ar", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto("/ar/");
  await page.locator(".tools-menu > summary").click();
  await page.waitForTimeout(400);
  await page.screenshot({ path: `${OUT}/n-mega-ar.png` });
});
test("age", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 700 });
  await page.goto("/age-calculator/");
  await page.waitForTimeout(400);
  await page.screenshot({ path: `${OUT}/n-age.png` });
  await page.goto("/barcode-generator/");
  await page.locator("text=Bar width").first().scrollIntoViewIfNeeded();
  await page.screenshot({ path: `${OUT}/n-barcode.png` });
});
