/// <reference types="node" />
// Each tool's `strings` scope (ToolMeta.strings) covers every UI key its island and shell ask
// for: the island and everything it imports at run time (source-keys.ts). A page in another locale
// is published once the chrome and its tools' scopes are reviewed there, and its island gets
// exactly its scope's strings (localeStrings), so a key outside the scope would fall back to English
// on a published page. Every key of a client dictionary belongs to some tool's scope, except the
// chrome lines that the server renders on tool pages (next step, privacy).
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { registry } from "../tools/registry";
import { inStringScope } from "./index";
import { askedBy, importGraph, SRC } from "./source-keys";
import age from "./ui.age.en.json";
import barcode from "./ui.barcode.en.json";
import breakEven from "./ui.breakeven.en.json";
import daysBetween from "./ui.daysbetween.en.json";
import daysFromToday from "./ui.daysfromtoday.en.json";
import deferred from "./ui.deferred.en.json";
import dividend from "./ui.dividend.en.json";
import en from "./ui.en.json";
import inflation from "./ui.inflation.en.json";
import margin from "./ui.margin.en.json";
import numberWords from "./ui.numberwords.en.json";
import overtime from "./ui.overtime.en.json";
import roi from "./ui.roi.en.json";
import server from "./ui.server.en.json";
import takeHome from "./ui.takehome.en.json";
import takeHomeAu from "./ui.takehome-au.en.json";
import textCompare from "./ui.textcompare.en.json";
import timeCard from "./ui.timecard.en.json";
import vat from "./ui.vat.en.json";
import wordCounter from "./ui.wordcounter.en.json";

/** Namespaces of the client dictionary that the server renders on tool pages: no island asks. */
const CHROME = ["nextStep", "privacy"];

const CLIENT_KEYS = [
  en,
  deferred,
  margin,
  inflation,
  breakEven,
  roi,
  vat,
  takeHome,
  takeHomeAu,
  timeCard,
  overtime,
  dividend,
  barcode,
  age,
  daysBetween,
  daysFromToday,
  wordCounter,
  textCompare,
  numberWords,
].flatMap((d) => Object.keys(d));
const ALL_KEYS = [...CLIENT_KEYS, ...Object.keys(server)];

/** Each tool's island component, from its line in ToolIsland.astro, else its folder's components. */
function islandEntries(id: string): string[] {
  const source = readFileSync(join(SRC, "tools", "ToolIsland.astro"), "utf8");
  const imports = new Map(
    [...source.matchAll(/import (\w+) from "\.\/([^"]+\.svelte)";/g)].map(([, name, path]) => [
      name,
      path,
    ]),
  );
  const line = new RegExp(`tool\\.id === "${id}" &&[^<]*<(\\w+)`).exec(source);
  const component = line ? imports.get(line[1] ?? "") : undefined;
  if (component) return [join(SRC, "tools", component)];
  const dir = join(SRC, "tools", id);
  return readdirSync(dir)
    .filter((name) => name.endsWith(".svelte"))
    .map((name) => join(dir, name));
}

describe("tool string scopes", () => {
  const scopes = registry.tools.map((tool) => {
    const asked = askedBy(importGraph(islandEntries(tool.id)));
    return { tool, keys: ALL_KEYS.filter(asked) };
  });

  it("finds each tool's island and the keys it asks for", () => {
    const of = (id: string) => scopes.find((scope) => scope.tool.id === id)?.keys ?? [];
    expect(of("compound-interest")).toContain("ci.copyFailed");
    expect(of("loan-calculator")).toContain("ln.schedule.download");
    // The pricing shell takes some of the loan and growth shells' keys.
    expect(of("profit-margin-calculator")).toEqual(
      expect.arrayContaining(["pm.percent", "ln.currency", "gr.error.whole"]),
    );
  });

  it("covers every key a tool's island or shell asks for", () => {
    const outside = scopes.flatMap(({ tool, keys }) =>
      keys.filter((key) => !inStringScope(key, tool.strings)).map((key) => `${tool.id}: ${key}`),
    );
    expect(outside).toEqual([]);
  });

  it("lists no entry that matches no key", () => {
    const unused = registry.tools.flatMap((tool) =>
      tool.strings
        .filter((entry) => !ALL_KEYS.some((key) => inStringScope(key, [entry])))
        .map((entry) => `${tool.id}: ${entry}`),
    );
    expect(unused).toEqual([]);
  });

  it("gives every client key to some tool, except the chrome lines", () => {
    const claimed = registry.tools.flatMap((tool) => tool.strings);
    const unclaimed = CLIENT_KEYS.filter((key) => !inStringScope(key, claimed));
    expect(unclaimed.filter((key) => !inStringScope(key, CHROME))).toEqual([]);
    expect(claimed.filter((entry) => inStringScope(entry, CHROME))).toEqual([]);
  });
});
