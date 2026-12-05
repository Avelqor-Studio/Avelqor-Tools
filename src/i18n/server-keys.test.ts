/// <reference types="node" />
// The server-only dictionary (ui.server.en.json) must hold no key that client code asks for:
// a client module that did would show the bare key. Client code is every Svelte component and every
// script in src/scripts, plus whatever they import at run time (source-keys.ts).
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { askedBy, importGraph, SRC, walk } from "./source-keys";
import en from "./ui.en.json";
import server from "./ui.server.en.json";

function clientModules(): string[] {
  const isTest = (path: string) => /\.(test|spec)\.ts$/.test(path);
  return importGraph(
    walk(SRC).filter(
      (path) =>
        !isTest(path) &&
        (path.endsWith(".svelte") ||
          (path.startsWith(join(SRC, "scripts")) && path.endsWith(".ts"))),
    ),
  );
}

describe("server-only UI strings", () => {
  const modules = clientModules();
  const asked = askedBy(modules);

  it("finds the client modules", () => {
    expect(modules.length).toBeGreaterThan(100);
    expect(asked("ci.copyFailed")).toBe(true);
  });

  it("holds no key that client code asks for", () => {
    expect(Object.keys(server).filter(asked)).toEqual([]);
  });

  it("leaves no server-only key in the client dictionary", () => {
    // A key no client module asks for belongs in ui.server.en.json, where it costs no client bytes.
    expect(Object.keys(en).filter((key) => !asked(key))).toEqual([]);
  });
});
