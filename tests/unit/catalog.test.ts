import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { registry } from "../../src/tools/registry";
import { liveCatalog, liveCount } from "../e2e/helpers/catalog";

// The e2e catalog reads tool.ts literals because Playwright can't run import.meta.glob. It must
// list exactly the registry's live tools, so a spec's expected counts follow the site's own.
describe("the e2e live tool catalog", () => {
  it("is the registry's live tools, with their category and English slug", () => {
    expect(liveCatalog()).toEqual(
      registry.liveTools
        .map((tool) => ({ id: tool.id, category: tool.category, slug: tool.slugs.en }))
        .toSorted((a, b) => a.id.localeCompare(b.id)),
    );
    expect(liveCount()).toBe(registry.liveTools.length);
    expect(liveCount("business")).toBe(registry.toolsByHub("business").length);
  });

  it("leaves out a tool of a later release, and fails on a tool.ts it cannot read", () => {
    const root = mkdtempSync(join(tmpdir(), "catalog-"));
    try {
      const tool = (id: string, release: number) =>
        `export default {\n  id: "${id}",\n  category: "qr",\n  release: ${release},\n  slugs: { en: "${id}" },\n};\n`;
      mkdirSync(join(root, "src/tools/now"), { recursive: true });
      mkdirSync(join(root, "src/tools/later"), { recursive: true });
      mkdirSync(join(root, "src/tools/shared"), { recursive: true });
      writeFileSync(join(root, "src/tools/registry.ts"), "const CURRENT_RELEASE: Release = 1;\n");
      writeFileSync(join(root, "src/tools/now/tool.ts"), tool("now", 1));
      writeFileSync(join(root, "src/tools/later/tool.ts"), tool("later", 2));
      expect(liveCatalog(root)).toEqual([{ id: "now", category: "qr", slug: "now" }]);
      writeFileSync(join(root, "src/tools/now/tool.ts"), "export default make();\n");
      expect(() => liveCatalog(root)).toThrow("No literal release in now/tool.ts");
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });
});
