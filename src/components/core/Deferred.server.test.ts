import { render } from "svelte/server";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import DeferredFixture from "./DeferredFixture.svelte";

// The server markup is what the island's hydration adopts and the part's own root hydrates later
//: one `.deferred` element whose children are a complete root render. In a production
// build, that is: under `astro dev` (and by default in Vitest) the children render inline.
describe("Deferred (server render)", () => {
  let body = "";

  beforeAll(() => {
    vi.stubEnv("DEV", false);
    body = render(DeferredFixture, { idPrefix: "isl" }).body;
  });

  afterAll(() => {
    vi.unstubAllEnvs();
  });

  it("renders the children inline in development", () => {
    vi.stubEnv("DEV", true);
    const dev = render(DeferredFixture, { idPrefix: "isl" }).body;
    vi.stubEnv("DEV", false);
    expect(dev).toMatch(/<div class="deferred">(<!---->)?<button type="button">Add 0<\/button>/);
    expect(dev).not.toContain("-deferred");
  });

  it("wraps the part in one element holding a root render of the children", () => {
    const part = body.match(/<div class="deferred" id="([^"]+)">(.*?)<\/div><!---->/s);
    expect(part?.[1]).toMatch(/^isl-s\d+-deferred$/);
    const inner = part?.[2] ?? "";
    expect(inner.startsWith("<!--[-->")).toBe(true);
    expect(inner.endsWith("<!--]-->")).toBe(true);
    expect(inner).toContain('<button type="button">Add 0</button>');
  });

  it("renders the children with the island's server state", () => {
    expect(body).toContain('<p data-outside="">0</p>');
  });

  it("gives ids inside the part a prefix of their own, so none repeats an island id", () => {
    const ids = [...body.matchAll(/ id="([^"]+)"/g)].map((m) => m[1]);
    expect(new Set(ids).size).toBe(ids.length);
    const fors = [...body.matchAll(/ for="([^"]+)"/g)].map((m) => m[1]);
    expect(fors).toHaveLength(2);
    for (const id of fors) expect(ids).toContain(id);
    expect(fors[1]).toMatch(/^field-isl-s\d+d-s\d+$/);
  });
});
