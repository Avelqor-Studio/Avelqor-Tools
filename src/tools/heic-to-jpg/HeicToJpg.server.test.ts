import { render } from "svelte/server";
import { describe, expect, it } from "vitest";
import HeicToJpg from "./HeicToJpg.svelte";

// The server render is the page's HTML before hydration: the picker, the options with the
// output notice (said before any conversion) and the empty live region. No Worker starts
// until the first conversion.
describe("HeicToJpg (server render)", () => {
  const { body } = render(HeicToJpg, { props: { locale: "en" } });

  it("renders the file picker with HEIF and the wrong formats in its accept list", () => {
    expect(body).toContain(">Choose HEIC photos<");
    expect(body).toMatch(/accept="[^"]*\.hif[^"]*\.png[^"]*"/);
  });

  it("renders JPG checked, the quality slider at 92 and the notice", () => {
    expect(body).toMatch(/<input[^>]*type="radio"[^>]*value="jpeg"[^>]*checked/);
    expect(body).toMatch(/<input[^>]*type="range"[^>]*min="50"[^>]*max="100"/);
    expect(body).toMatch(/aria-valuetext="92%"/);
    expect(body).toContain("Converted JPGs don't keep camera or location data.");
    expect(body).toMatch(/<output[^>]*for="[^"]+"[^>]*>92%<\/output>/);
    expect(body).toMatch(/class="[^"]*\bsegmented\b/);
  });

  it('renders Convert disabled, described by the visible "Add files first"', () => {
    const button = /<button[^>]*>(?:(?!<\/button>)[\s\S])*Convert to JPG/.exec(body)?.[0] ?? "";
    expect(button).toMatch(/\sdisabled/);
    const id = /aria-describedby="([^"]+)"/.exec(button)?.[1];
    expect(body).toMatch(new RegExp(`id="${id}"[^>]*>Add files first<`));
  });

  it("renders an empty polite live region and no file list", () => {
    expect(body).toMatch(/role="status"[^>]*data-announcer[^>]*><\/p>/);
    expect(body).not.toContain("<li");
  });
});
