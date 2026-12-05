/// <reference types="node" />
import { createHash } from "node:crypto";
import { readdirSync, readFileSync } from "node:fs";
import { render } from "svelte/server";
import { describe, expect, it } from "vitest";
import Icon from "../components/core/Icon.svelte";
import * as icons from ".";

// The supplied UI icons: each file in ./svg/ still meets RULES.md, and the
// module exports it unchanged with icons.json's `mirrorInRtl`.

const DIR = "src/icons/svg";
const files = readdirSync(DIR).filter((name) => name.endsWith(".svg"));
const meta = JSON.parse(readFileSync("src/icons/icons.json", "utf8")) as Record<
  string,
  { mirrorInRtl: boolean; dot: boolean }
>;
const exported = Object.values(icons) as icons.UiIcon[];
const ROOT =
  '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round">';

describe("Avelqor UI icons", () => {
  it("exports every file in ./svg once, by its file name", () => {
    expect(exported.map((icon) => `${icon.name}.svg`).toSorted()).toEqual(files.toSorted());
    expect(files).toHaveLength(25);
  });

  it.each(files)("%s meets RULES.md", (file) => {
    const svg = readFileSync(`${DIR}/${file}`, "utf8");
    expect(svg.startsWith(ROOT)).toBe(true);
    expect(svg.endsWith("</svg>")).toBe(true);
    const children = [...svg.slice(ROOT.length, -"</svg>".length).matchAll(/<(\w+)([^>]*)\/>/g)];
    expect(children.length).toBeGreaterThan(0);
    expect(children.length).toBeLessThanOrEqual(6);
    for (const [, tag, attrs = ""] of children) {
      expect(["path", "rect", "circle"]).toContain(tag);
      expect(attrs).not.toMatch(/\s(transform|id|style|class|stroke|stroke-width)=/);
      // The only fill is the r="1.25" dot.
      if (/\sfill=/.test(attrs)) expect(attrs).toMatch(/r="1\.25" fill="currentColor"$/);
    }
    expect(svg).not.toMatch(/#[0-9a-f]{3,8}\b|<!--|<script|on\w+=|href=/i);
    expect(/fill="currentColor"/.test(svg), "dot as icons.json says").toBe(
      meta[file.slice(0, -4)]?.dot,
    );
  });

  it("keeps icons.json's mirrorInRtl: only the forward arrow and chevron mirror", () => {
    for (const icon of exported)
      expect(icon.mirrorInRtl, icon.name).toBe(meta[icon.name]?.mirrorInRtl);
    expect(exported.filter((icon) => icon.mirrorInRtl).map((icon) => icon.name)).toEqual([
      "arrow-forward",
      "chevron-forward",
    ]);
  });

  it("renders the file's own elements, decorative, with the set's stroke", () => {
    const svg = readFileSync(`${DIR}/check.svg`, "utf8");
    const { body } = render(Icon, { props: { icon: icons.check, size: 20 } });
    expect(body).toContain(svg.slice(ROOT.length, -"</svg>".length));
    expect(body).toContain('stroke-width="1.5"');
    expect(body).toContain('aria-hidden="true"');
    expect(body).toContain('focusable="false"');
    expect(body).not.toContain("icon-mirror");
  });

  it("marks only mirroring icons for the right-to-left rule", () => {
    expect(render(Icon, { props: { icon: icons.chevronForward } }).body).toContain(
      'class="icon-mirror"',
    );
    expect(readFileSync("src/styles/utilities.css", "utf8")).toMatch(
      /\[dir="rtl"\] \.icon-mirror \{\s*scale: -1 1;/,
    );
  });

  it("names a labelled icon for assistive tech", () => {
    const { body } = render(Icon, { props: { icon: icons.copy, label: "Copy" } });
    expect(body).toContain('role="img"');
    expect(body).toContain('aria-label="Copy"');
    expect(body).not.toContain("aria-hidden");
  });

  it("keeps every file byte for byte as supplied (SHA256SUMS)", () => {
    const sums = readFileSync(`${DIR}/../SHA256SUMS`, "utf8").trim().split(/\r?\n/);
    expect(sums.map((line) => line.split("  ")[1]).toSorted()).toEqual(files.toSorted());
    for (const line of sums) {
      const [hash, name] = line.split("  ");
      const actual = createHash("sha256")
        .update(readFileSync(`${DIR}/${name}`))
        .digest("hex");
      expect(actual, name).toBe(hash);
    }
  });
});
