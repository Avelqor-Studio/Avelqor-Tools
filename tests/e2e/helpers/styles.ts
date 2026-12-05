import type { Page } from "@playwright/test";

/**
 * Adds test-only CSS to the page. The built site's enforced CSP refuses inline <style>
 * (page.addStyleTag), so the rules go in through a constructed stylesheet instead.
 */
export async function addStyles(page: Page, css: string): Promise<void> {
  await page.evaluate((rules) => {
    const sheet = new CSSStyleSheet();
    sheet.replaceSync(rules);
    document.adoptedStyleSheets = [...document.adoptedStyleSheets, sheet];
  }, css);
}
