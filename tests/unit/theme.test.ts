/// <reference types="node" />
import { createHash } from "node:crypto";
import { describe, expect, it, vi } from "vitest";
import { contentSecurityPolicy, inlineSources } from "../../scripts/headers";
import { THEME_SCRIPT, THEME_SCRIPT_HASH, THEME_STORAGE_KEY } from "../../src/config/theme";

// The theme bootstrap contract: its hash is in the site's script policy,
// and it leaves the page on the OS setting when storage is blocked.

const hashOf = (text: string) =>
  `'sha256-${createHash("sha256").update(text, "utf8").digest("base64")}'`;

/** Runs the script against a fake <html> and localStorage. */
function run(storage: { getItem(key: string): string | null }, initial?: string) {
  const attributes = new Map<string, string>(initial ? [["data-theme", initial]] : []);
  const documentElement = {
    setAttribute: (name: string, value: string) => attributes.set(name, value),
    removeAttribute: (name: string) => attributes.delete(name),
  };
  new Function("localStorage", "document", THEME_SCRIPT)(storage, { documentElement });
  return attributes.get("data-theme");
}

describe("theme bootstrap script", () => {
  it("has the hash the constant records", () => {
    expect(hashOf(THEME_SCRIPT)).toBe(THEME_SCRIPT_HASH);
  });

  it("is allowed by the generated page CSP (fails if the hash is missing)", () => {
    // scripts/headers.ts hashes each page's inline scripts into its policy; the bootstrap
    // must hash to the recorded constant there too. e2e (security.spec.ts) checks served pages.
    const sources = inlineSources(`<script>${THEME_SCRIPT}</script>`);
    expect(sources.scripts).toEqual([THEME_SCRIPT_HASH]);
    const policy = contentSecurityPolicy(sources);
    const scriptSrc = policy.split(";").find((part) => part.trim().startsWith("script-src"));
    expect(scriptSrc?.trim().split(/\s+/)).toContain(hashOf(THEME_SCRIPT));
    expect(policy).not.toContain("'unsafe-inline'");
  });

  it("reads the agreed storage key", () => {
    expect(THEME_STORAGE_KEY).toBe("avelqor-theme");
    expect(THEME_SCRIPT).toContain(`"${THEME_STORAGE_KEY}"`);
  });

  it.each([
    ["light", "light"],
    ["dark", "dark"],
    [null, undefined],
    ["system", undefined],
    ["purple", undefined],
  ])("stored %s gives data-theme %s", (stored, expected) => {
    expect(run({ getItem: () => stored }, "dark")).toBe(expected);
  });

  it("leaves the OS setting without an error when storage is blocked", () => {
    const getItem = vi.fn(() => {
      throw new DOMException("blocked", "SecurityError");
    });
    expect(() => run({ getItem })).not.toThrow();
    expect(run({ getItem })).toBeUndefined();
  });
});
