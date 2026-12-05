import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "./fixtures";

test("home page is served with _headers applied and has no axe violations", async ({ page }) => {
  const response = await page.goto("/");

  expect(response?.status()).toBe(200);
  // Cloudflare Pages adds nosniff by default; X-Frame-Options only comes from public/_headers.
  expect(response?.headers()["x-frame-options"]).toBe("DENY");
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();

  const { violations } = await new AxeBuilder({ page }).analyze();
  expect(violations).toEqual([]);
});
