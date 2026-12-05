import { render } from "svelte/server";
import { describe, expect, it } from "vitest";
import ImageResizer from "./ImageResizer.svelte";

// The server render is the page's HTML before hydration: the picker, the size settings, the format
// row with the no-metadata notice (said before any resize) and the empty live region.
// No Worker starts until the first resize; WebP is offered only after detection.
describe("ImageResizer (server render)", () => {
  const presets = [{ label: "Full HD (1080p)", width: 1920, height: 1080 }];
  const { body } = render(ImageResizer, { props: { locale: "en", presets } });

  it("renders the picker for JPG, PNG and WebP, without HEIC in its accept list", () => {
    expect(body).toContain(">Choose images<");
    expect(body).toMatch(/accept="[^"]*\.webp[^"]*"/);
    expect(body).not.toMatch(/accept="[^"]*heic/);
  });

  it("starts in pixels mode with the proportions lock on", () => {
    expect(body).toMatch(/<input[^>]*type="radio"[^>]*value="pixels"[^>]*checked/);
    expect(body).toContain("Type one side: the other keeps each image's proportions.");
    expect(body).toMatch(/<input[^>]*type="checkbox"[^>]*checked/);
    expect(body).toContain(">Width (px)<");
  });

  it("offers same as input, JPG and PNG, quality 92 and the notice", () => {
    expect(body).toMatch(/<option value="same"[^>]*>Same as input<\/option>/);
    expect(body).not.toContain(">WebP</option>");
    expect(body).toMatch(/aria-valuetext="92%"/);
    expect(body).toContain("Resized images don't keep camera or location data.");
  });

  it('renders Resize disabled, described by the visible "Add images first"', () => {
    const button = /<button[^>]*>(?:(?!<\/button>)[\s\S])*Resize images/.exec(body)?.[0] ?? "";
    expect(button).toMatch(/\sdisabled/);
    const id = /aria-describedby="([^"]+)"/.exec(button)?.[1];
    expect(body).toMatch(new RegExp(`id="${id}"[^>]*>Add images first<`));
  });

  it("renders an empty polite live region and no file list", () => {
    expect(body).toMatch(/role="status"[^>]*data-announcer[^>]*><\/p>/);
    expect(body).not.toContain("<li");
  });
});
