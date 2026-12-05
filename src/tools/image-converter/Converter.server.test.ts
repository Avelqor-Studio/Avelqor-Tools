import { render } from "svelte/server";
import { describe, expect, it } from "vitest";
import Converter from "./Converter.svelte";
import type { PresetId } from "./presets";

// The server render is the page's HTML before hydration: the picker for the page's
// formats, the options its output needs, the no-metadata notice and the empty live
// region. No Worker starts until the first conversion; WebP and AVIF are tested after.
describe("Converter (server render)", () => {
  const html = (preset: PresetId) => render(Converter, { props: { preset, locale: "en" } }).body;

  it("PNG to JPG: takes PNG only, with quality and the JPG transparency notice", () => {
    const body = html("png-to-jpg");
    expect(body).toContain("PNG. Drag or paste files here");
    expect(body).not.toContain("<select");
    expect(body).toMatch(/aria-valuetext="92%"/);
    expect(body).toContain("Transparent areas become white in JPG.");
  });

  it("JPG to PNG: no format choice and no quality slider", () => {
    const body = html("jpg-to-png");
    expect(body).not.toContain('type="range"');
    expect(body).toContain("Converted images don't keep camera or location data.");
  });

  it("PNG to WebP takes PNG and JPG; nothing claims WebP support before detection", () => {
    const body = html("png-to-webp");
    expect(body).toContain("PNG or JPG. Drag or paste files here");
    expect(body).not.toContain("data-webp-unsupported");
  });

  it("the hub lists its inputs and offers JPG and PNG before WebP is detected", () => {
    const body = html("image-converter");
    expect(body).toContain("JPG, PNG, WebP, GIF, BMP, AVIF, TIFF or SVG. Drag or paste files here");
    expect(body).toMatch(/<option value="jpeg"[^>]*>JPG<\/option>/);
    expect(body).toMatch(/<option value="png"[^>]*>PNG<\/option>/);
    expect(body).not.toContain(">WebP</option>");
    expect(body).not.toMatch(/accept="[^"]*heic/);
  });

  it("PNG to ICO: the size checkboxes with 16, 32 and 48 on, and no quality slider", () => {
    const body = html("png-to-ico");
    expect(body).toMatch(/<legend[^>]*>Icon sizes<\/legend>/);
    const checked = [...body.matchAll(/<input type="checkbox"[^>]*value="(\d+)"[^>]*>/g)]
      .filter(([tag]) => /\schecked/.test(tag))
      .map(([, size]) => Number(size));
    expect(checked).toEqual([16, 32, 48]);
    expect(body).not.toContain('type="range"');
    // The hint and the (empty) error live region describe the group.
    const [hint, error] =
      /<fieldset[^>]*aria-describedby="([^" ]+) ([^"]+)"/.exec(body)?.slice(1) ?? [];
    expect(body).toMatch(
      new RegExp(`id="${hint}"[^>]*>Smaller sizes are resized from the largest\.<`),
    );
    expect(body).toMatch(new RegExp(`id="${error}"[^>]*role="status"[^>]*>\s*</p>`));
  });

  it("SVG to PNG: the size choice, scale 1× by default", () => {
    const body = html("svg-to-png");
    expect(body).toContain("data-svg-options");
    expect(body).toMatch(/<option value="1"[^>]*selected[^>]*>1× \(its own size\)<\/option>/);
    expect(body).toContain("SVG. Drag or paste files here");
  });

  it('renders Convert disabled, described by "Add images first", and an empty live region', () => {
    const body = html("png-to-jpg");
    const button = /<button[^>]*>(?:(?!<\/button>)[\s\S])*Convert images/.exec(body)?.[0] ?? "";
    expect(button).toMatch(/\sdisabled/);
    const id = /aria-describedby="([^"]+)"/.exec(button)?.[1];
    expect(body).toMatch(new RegExp(`id="${id}"[^>]*>Add images first<`));
    expect(body).toMatch(/role="status"[^>]*data-announcer[^>]*><\/p>/);
    expect(body).not.toContain("<li");
  });
});
