import { render } from "svelte/server";
import { describe, expect, it } from "vitest";
import ExifRemover from "./ExifRemover.svelte";

// The server render is the page's HTML before hydration: the Dropzone with its real button and
// the empty live region; no Worker starts until the first file.
describe("ExifRemover (server render)", () => {
  const { body } = render(ExifRemover, { props: { locale: "en" } });

  it("renders the file picker with its label and accepted types", () => {
    expect(body).toContain(">Choose images<");
    expect(body).toMatch(/accept="[^"]*\.heic[^"]*"/);
    expect(body).toContain("JPG, PNG or WebP.");
  });

  it("renders an empty polite live region and no file list", () => {
    expect(body).toMatch(/role="status"[^>]*data-announcer[^>]*><\/p>/);
    expect(body).not.toContain("<li");
  });
});
