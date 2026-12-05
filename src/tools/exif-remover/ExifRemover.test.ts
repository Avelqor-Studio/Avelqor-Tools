// @vitest-environment happy-dom
/// <reference types="node" />
import { readFileSync } from "node:fs";
import { flushSync, mount, unmount } from "svelte";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import en from "../../i18n/ui.en.json";
import { readMetadata } from "../../lib/image/metadata/read";
import { verifyClean } from "../../lib/image/metadata/verify";
import type { Outcome } from "../../lib/worker/protocol";
import { cleanBytes, scanBytes } from "./pipeline";

// The Worker client is replaced by one that runs the pipeline in-process (happy-dom has no
// Worker): the island's flow, messages and downloads are what is tested here; the real Worker
// runs in tests/e2e/dev-exif-remover.spec.ts.
const control = vi.hoisted(() => ({ hold: null as Promise<void> | null }));
vi.mock("./client", () => ({
  createExifClient: () => ({
    run: async (
      op: "scan" | "clean",
      { file }: { file: File },
      options?: { signal?: AbortSignal },
    ): Promise<Outcome<unknown, string>> => {
      if (control.hold) await control.hold;
      if (options?.signal?.aborted) return { ok: false, code: "cancelled", detail: "" };
      const bytes = new Uint8Array(await file.arrayBuffer());
      if (op === "scan") return scanBytes(bytes);
      const result = cleanBytes(bytes);
      if (!result.ok) return result;
      const { bytes: out, type, removedBytes, after } = result.value;
      return { ok: true, value: { blob: new Blob([out], { type }), removedBytes, after } };
    },
    terminate: () => {},
  }),
}));
const saved: { blob: Blob; name: string }[] = [];
vi.mock("../../lib/files/download", () => ({
  saveBlob: (blob: Blob, name: string) => saved.push({ blob, name }),
}));
vi.mock("../../lib/zip", () => ({
  ZIP_MAX_BYTES: 512 * 1024 * 1024,
  createZip: async (files: readonly { name: string }[]) => ({
    ok: true,
    value: new Blob([files.map((f) => f.name).join("\n")]),
  }),
}));

const ExifRemover = (await import("./ExifRemover.svelte")).default;

const fixture = (name: string, rename = name, type = "image/jpeg") =>
  new File([readFileSync(`tests/fixtures/images/synthetic/${name}`)], rename, { type });

let target: HTMLElement;
let component: ReturnType<typeof mount> | undefined;

beforeEach(() => {
  target = document.createElement("main");
  document.body.append(target);
  saved.length = 0;
  control.hold = null;
});

afterEach(() => {
  if (component) unmount(component);
  component = undefined;
  target.remove();
});

function render(props: Record<string, unknown> = {}): void {
  component = mount(ExifRemover, { target, props: { locale: "en", ...props } });
  flushSync();
}

async function settle(): Promise<void> {
  for (let i = 0; i < 20; i++) {
    await new Promise((resolve) => setTimeout(resolve, 0));
    flushSync();
  }
}

async function add(...files: File[]): Promise<void> {
  const input = target.querySelector<HTMLInputElement>('input[type="file"]');
  if (!input) throw new Error("no file input");
  Object.defineProperty(input, "files", { value: files, configurable: true });
  input.dispatchEvent(new Event("change", { bubbles: true }));
  await settle();
}

const button = (name: string): HTMLButtonElement => {
  const found = [...target.querySelectorAll("button")].find(
    (el) => el.textContent?.replace(/\s+/g, " ").trim() === name,
  );
  if (!found) throw new Error(`no button "${name}"`);
  return found;
};
const rowOf = (name: string): HTMLElement => {
  const heading = [...target.querySelectorAll("h3")].find((h) => h.textContent === name);
  const row = heading?.closest("li");
  if (!row) throw new Error(`no row "${name}"`);
  return row;
};
const announcer = () => target.querySelector("[data-announcer]")?.textContent ?? "";

describe("ExifRemover", () => {
  it("shows what each file holds, coordinates only on demand", async () => {
    render();
    await add(fixture("png-exif-xmp-icc.png", "eiffel.png", "image/png"));
    const row = rowOf("eiffel.png");
    expect(row.textContent).toContain(en["exif.found.title"]);
    for (const label of ["Location", "Camera or phone", "Date taken", "Software", "XMP metadata"]) {
      expect(row.textContent).toContain(label);
    }
    expect(row.textContent).toContain("Avelqor Synthetic Fixture");
    expect(row.textContent).not.toContain("48.858222");
    const reveal = button(en["exif.location.show"]);
    expect(reveal.getAttribute("aria-expanded")).toBe("false");
    reveal.click();
    flushSync();
    expect(row.textContent).toContain("48.858222° N, 2.294500° E");
    expect(row.textContent).toContain("Altitude: 35 m");
    expect(button(en["exif.location.hide"]).getAttribute("aria-expanded")).toBe("true");
    expect(announcer()).toBe("Checked 1 file.");
  });

  it("cleans, verifies and downloads under the original name", async () => {
    render();
    await add(fixture("jpeg-c2pa.jpg", "Fotoğraf 1.jpg"));
    button(en["exif.clean"]).click();
    await settle();
    const row = rowOf("Fotoğraf 1.jpg");
    expect(row.textContent).toContain(en["exif.verified"]);
    expect(row.textContent).toContain(en["exif.kept.icc"]);
    expect(announcer()).toBe("Cleaned and verified 1 file.");
    expect(document.activeElement?.textContent?.trim()).toBe(en["exif.files"]);
    button("Download Fotoğraf 1.jpg").click();
    expect(saved.map((s) => s.name)).toEqual(["Fotoğraf 1.jpg"]);
    const out = new Uint8Array((await saved[0]?.blob.arrayBuffer()) ?? new ArrayBuffer(0));
    expect(verifyClean(readMetadata(out))).toEqual({ ok: true });
  });

  it("offers one ZIP for two or more verified files", async () => {
    render();
    await add(
      fixture("png-c2pa.png", "a.png", "image/png"),
      fixture("webp-exif-xmp-icc.webp", "b.webp", "image/webp"),
    );
    expect(() => button(en["exif.downloadZip"])).toThrow();
    button(en["exif.clean"]).click();
    await settle();
    button(en["exif.downloadZip"]).click();
    await settle();
    expect(saved.map((s) => s.name)).toEqual(["images-without-metadata.zip"]);
    expect(target.textContent).toContain("ZIP ready: images-without-metadata.zip.");
  });

  it("explains HEIC, with a link only when the page is given", async () => {
    const heic = new File(
      [new Uint8Array([0, 0, 0, 20, ...new TextEncoder().encode("ftypheic\0\0\0\0mif1")])],
      "IMG_0001.HEIC",
    );
    render();
    await add(heic);
    expect(rowOf("IMG_0001.HEIC").textContent).toContain(en["exif.error.heic.plain"]);
    expect(rowOf("IMG_0001.HEIC").querySelector("a")).toBeNull();
    unmount(component as ReturnType<typeof mount>);
    render({ heicHref: "/heic-to-jpg/" });
    await add(heic);
    const link = rowOf("IMG_0001.HEIC").querySelector("a");
    expect(link?.getAttribute("href")).toBe("/heic-to-jpg/");
    expect(link?.textContent).toBe("HEIC to JPG");
  });

  it("blocks a file the cleaner refuses, with a specific message", async () => {
    render();
    const damaged = new File(
      [readFileSync("tests/fixtures/images/synthetic/jpeg-c2pa.jpg").subarray(0, 240_000)],
      "cut.jpg",
    );
    await add(damaged);
    const row = rowOf("cut.jpg");
    expect(row.textContent).toContain(en["exif.found.incomplete"]);
    button(en["exif.clean"]).click();
    await settle();
    expect(row.textContent).toContain(en["exif.error.unreadable"]);
    expect(() => button("Download cut.jpg")).toThrow();
    expect(announcer()).toBe("Cleaned and verified 0 files. 1 file could not be cleaned.");
  });

  it("cancels queued work and keeps the found summary", async () => {
    render();
    await add(fixture("png-c2pa.png", "a.png", "image/png"));
    let release = () => {};
    control.hold = new Promise((resolve) => {
      release = resolve;
    });
    button(en["exif.clean"]).click();
    await settle();
    expect(rowOf("a.png").textContent).toContain(en["exif.status.cleaning"]);
    button(en["exif.cancel"]).click();
    await settle();
    release();
    await settle();
    expect(rowOf("a.png").textContent).toContain(en["exif.status.cancelled"]);
    expect(rowOf("a.png").textContent).toContain(en["exif.found.title"]);
  });

  it("removes files one by one or all at once", async () => {
    render();
    await add(fixture("png-c2pa.png", "a.png", "image/png"), fixture("png-c2pa.png", "b.png"));
    button("Remove a.png").click();
    flushSync();
    expect(target.querySelectorAll("li")).toHaveLength(1);
    button(en["exif.clear"]).click();
    flushSync();
    expect(target.querySelectorAll("li")).toHaveLength(0);
  });

  // WCAG 2.4.3: the focused Remove button unmounts, so focus moves on.
  it("moves focus to the next file, the previous one, then the picker on Remove", async () => {
    const focused = () => document.activeElement?.textContent?.replace(/\s+/g, " ").trim();
    render();
    await add(
      fixture("png-c2pa.png", "a.png", "image/png"),
      fixture("png-c2pa.png", "b.png", "image/png"),
      fixture("png-c2pa.png", "c.png", "image/png"),
    );
    button("Remove b.png").click();
    await settle();
    expect(focused()).toBe("Remove c.png");
    button("Remove c.png").click();
    await settle();
    expect(focused()).toBe("Remove a.png");
    button("Remove a.png").click();
    await settle();
    expect(target.querySelectorAll("li")).toHaveLength(0);
    expect(focused()).toBe(en["exif.dropzone.label"]);
  });

  it("moves focus to the picker on Remove all files", async () => {
    render();
    await add(
      fixture("png-c2pa.png", "a.png", "image/png"),
      fixture("png-c2pa.png", "b.png", "image/png"),
    );
    button(en["exif.clear"]).click();
    await settle();
    expect(target.querySelectorAll("li")).toHaveLength(0);
    expect(document.activeElement?.textContent?.trim()).toBe(en["exif.dropzone.label"]);
  });
});
