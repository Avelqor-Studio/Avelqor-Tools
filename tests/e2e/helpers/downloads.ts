import type { Page } from "@playwright/test";

// The names our code hands the browser: the `download` attribute of every link clicked on a blob:
// URL (src/lib/files/download.ts). Browsers may change that name when saving:
// Chromium on Linux with a non-UTF-8 locale saves non-ASCII names as "download", Linux WebKit turns
// spaces into "_", and Firefox replaces an extension that does not match the Blob's MIME type. So
// suggestedFilename() is asserted only for ASCII names without spaces whose extension matches the
// content, and the cleaned file name is checked on the name handed over.
export async function recordDownloadNames(page: Page): Promise<void> {
  await page.addInitScript(() => {
    const names: string[] = [];
    (window as unknown as { __downloadNames: string[] }).__downloadNames = names;
    const click = HTMLAnchorElement.prototype.click;
    HTMLAnchorElement.prototype.click = function (this: HTMLAnchorElement) {
      if (this.href.startsWith("blob:")) names.push(this.download);
      return click.call(this);
    };
  });
}

export const downloadNames = (page: Page): Promise<string[]> =>
  page.evaluate(() => (window as unknown as { __downloadNames: string[] }).__downloadNames);
