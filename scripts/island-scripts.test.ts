import { describe, expect, it } from "vitest";
import { THEME_SCRIPT } from "../src/config/theme";
import { inlineSources } from "./headers";
import { moveIslandScripts } from "./island-scripts";

// Astro's island prescripts move from the body to <head>, before any stylesheet.

const THEME = `<script>${THEME_SCRIPT}</script>`;
const DIRECTIVE =
  "<script>(function(){let e=async e=>{await(await e())()};(self.Astro||(self.Astro={})).load=e,window.dispatchEvent(new Event(`astro:load`))})();</script>";
const IDLE =
  "<script>(function(){let e=(e,t)=>{};(self.Astro||(self.Astro={})).idle=e,window.dispatchEvent(new Event(`astro:idle`))})();</script>";
const ISLAND =
  "<script>(function(){class o extends HTMLElement{connectedCallback(){if(a<b){}}}customElements.get(`astro-island`)||customElements.define(`astro-island`,o)})();</script>";
const ISLAND_STYLES = "<style>astro-island,astro-slot,astro-static-slot{display:contents}</style>";

const page = (body: string) =>
  `<!DOCTYPE html><html lang="en"><head><meta charset="utf-8">${THEME}<meta name="x"><link rel="stylesheet" href="/a.css"><style>p{}</style><script type="application/ld+json">{}</script></head><body><main><h1>T</h1><div data-section="tool">${body}</div><p class="direct-answer">A</p></main><script type="module" src="/m.js"></script></body></html>`;

describe("moveIslandScripts", () => {
  const before = page(
    `${ISLAND_STYLES}${DIRECTIVE}${ISLAND}<astro-island uid="x" client="load"></astro-island>`,
  );
  const after = moveIslandScripts(before);

  it("puts the prescripts right after the theme bootstrap, before any stylesheet", () => {
    expect(after.indexOf(`${THEME}${DIRECTIVE}${ISLAND}`)).toBeGreaterThan(0);
    expect(after.indexOf(ISLAND)).toBeLessThan(after.indexOf('<link rel="stylesheet"'));
    expect(after.indexOf(ISLAND)).toBeLessThan(after.indexOf("<body"));
  });

  it("leaves no classic inline script in the body; data, module and style elements stay", () => {
    const body = after.slice(after.indexOf("<body"));
    expect(body).not.toMatch(/<script>/);
    expect(body).toContain(ISLAND_STYLES);
    expect(body).toContain('<script type="module" src="/m.js"></script>');
    expect(after).toContain('<script type="application/ld+json">{}</script>');
  });

  it("keeps the scripts byte for byte, so the page's CSP hashes stay the same", () => {
    expect(inlineSources(after).scripts.toSorted()).toEqual(
      inlineSources(before).scripts.toSorted(),
    );
    expect(inlineSources(after).styles).toEqual(inlineSources(before).styles);
  });

  it("moves every directive script, in page order", () => {
    const two = moveIslandScripts(
      page(`${DIRECTIVE}${ISLAND}<astro-island></astro-island>${IDLE}`),
    );
    expect(two).toContain(`${THEME}${DIRECTIVE}${ISLAND}${IDLE}`);
  });

  it("leaves a page without islands unchanged", () => {
    const plain = page("<p>no island</p>");
    expect(moveIslandScripts(plain)).toBe(plain);
  });

  it("refuses a page whose head has no theme bootstrap", () => {
    const broken = before.replace(THEME, "");
    expect(() => moveIslandScripts(broken)).toThrow(/theme bootstrap/);
  });
});
