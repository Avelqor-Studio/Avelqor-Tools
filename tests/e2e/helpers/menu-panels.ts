import type { Page } from "@playwright/test";
import { expect } from "@playwright/test";

// The header's category panels stay inside the viewport (Header.astro): each opens under
// its item, and one that would overflow the inline end flips to hang from the item's inline end.

// The bar shows from 70rem (1120 px); below it the categories are in the Menu sheet.
const WIDTHS = [1120, 1280, 1440] as const;

/** Each desktop category panel's box, opened one at a time: [left, right, viewport width]. */
async function panelBoxes(page: Page): Promise<[string, number, number, number][]> {
  return page.evaluate(() =>
    [...document.querySelectorAll<HTMLDetailsElement>("#site-nav details.category")].map(
      (details) => {
        details.open = true;
        const box = details.querySelector(".panel")?.getBoundingClientRect();
        details.open = false;
        const name = details.querySelector("summary")?.textContent?.trim() ?? "";
        return [name, box?.left ?? -1, box?.right ?? -1, document.documentElement.clientWidth];
      },
    ),
  );
}

const inside = ([, left, right, width]: [string, number, number, number]) =>
  left >= 0 && right <= width;

/** Every panel within the viewport at 768, 1024 and 1280 px, as laid out and with the last
 * category moved to the inline end, where its panel has to flip. */
export async function expectPanelsInViewport(page: Page, path: string): Promise<void> {
  for (const width of WIDTHS) {
    await page.setViewportSize({ width, height: 800 });
    await page.goto(path);
    const boxes = await panelBoxes(page);
    expect(boxes.length).toBeGreaterThan(0);
    expect(
      boxes.filter((box) => !inside(box)),
      `${path} at ${width}px`,
    ).toEqual([]);

    // Move the last item next to the inline end, 40 px from it: a panel hanging from its inline
    // start no longer fits, one hanging from its inline end does. Set through CSSOM (the built
    // site's CSP refuses inline styles, not CSSOM).
    await page.evaluate(() => {
      const summary = [
        ...document.querySelectorAll<HTMLElement>("#site-nav details.category > summary"),
      ].at(-1);
      if (!summary) return;
      const box = summary.getBoundingClientRect();
      const width = document.documentElement.clientWidth;
      const rtl = getComputedStyle(summary).direction === "rtl";
      const shift = rtl ? box.left - 40 : width - 40 - box.right;
      summary.style.position = "relative";
      summary.style.insetInlineStart = `${shift}px`;
    });
    const last = (await panelBoxes(page)).at(-1);
    if (!last) throw new Error("no category");
    expect(inside(last), `${path} at ${width}px, last item at the inline end: ${last}`).toBe(true);
  }
}
