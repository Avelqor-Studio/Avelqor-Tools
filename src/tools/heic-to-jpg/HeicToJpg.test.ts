// @vitest-environment happy-dom
/// <reference types="node" />
import { readFileSync } from "node:fs";
import { flushSync, mount, unmount } from "svelte";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import en from "../../i18n/ui.en.json";
import type { Outcome } from "../../lib/worker/protocol";
import type { ConvertCode, Converted, ConvertOptions } from "./logic";

// The Worker client is replaced by a fake (happy-dom has no Worker, and libheif runs in
// pipeline.test.ts): the island's flow, messages, focus and downloads are tested here; the real
// Worker runs in tests/e2e/dev-heic-to-jpg-island.spec.ts. The content check (headKind) is real.
const control = vi.hoisted(() => ({
  hold: null as Promise<void> | null,
  /** When set, only this file waits for `hold`. */
  holdName: null as string | null,
  calls: [] as { name: string; options: ConvertOptions }[],
  outcomes: new Map<string, Outcome<Converted, ConvertCode>>(),
}));
vi.mock("./client", () => ({
  createHeicClient: () => ({
    convert: async (file: File, options: ConvertOptions, signal?: AbortSignal) => {
      control.calls.push({ name: file.name, options });
      if (control.hold && (control.holdName ?? file.name) === file.name) await control.hold;
      if (signal?.aborted) return { ok: false, code: "cancelled", detail: "" };
      return (
        control.outcomes.get(file.name) ?? {
          ok: true,
          value: {
            blob: new Blob([new Uint8Array(1200)], {
              type: options.format === "png" ? "image/png" : "image/jpeg",
            }),
            width: 1200,
            height: 800,
            notes: [],
          },
        }
      );
    },
    terminate: () => {},
  }),
}));
const saved: { blob: Blob; name: string }[] = [];
vi.mock("../../lib/files/download", () => ({
  saveBlob: (blob: Blob, name: string) => saved.push({ blob, name }),
}));
const zipped: string[][] = [];
vi.mock("../../lib/zip", () => ({
  ZIP_MAX_BYTES: 512 * 1024 * 1024,
  createZip: async (files: readonly { name: string }[]) => {
    zipped.push(files.map((f) => f.name));
    return { ok: true, value: new Blob(["zip"]) };
  },
}));

const HeicToJpg = (await import("./HeicToJpg.svelte")).default;

const DIR = "tests/fixtures/images/heic-fyi/";
const heic = (name: string, source = "orientation-1.heic") =>
  new File([readFileSync(`${DIR}${source}`)], name);
const png = (name: string) =>
  new File([readFileSync("tests/fixtures/images/synthetic/png-c2pa.png")], name, {
    type: "image/png",
  });

let target: HTMLElement;
let component: ReturnType<typeof mount> | undefined;

beforeEach(() => {
  target = document.createElement("main");
  document.body.append(target);
  saved.length = 0;
  zipped.length = 0;
  control.hold = null;
  control.holdName = null;
  control.calls.length = 0;
  control.outcomes.clear();
});

afterEach(() => {
  if (component) unmount(component);
  component = undefined;
  target.remove();
});

function render(props: Record<string, unknown> = {}): void {
  component = mount(HeicToJpg, { target, props: { locale: "en", ...props } });
  flushSync();
}

async function settle(): Promise<void> {
  for (let i = 0; i < 30; i++) {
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

const text = (el: Element | null | undefined) => el?.textContent?.replace(/\s+/g, " ").trim();
const button = (name: string): HTMLButtonElement => {
  const found = [...target.querySelectorAll("button")].find((el) => text(el) === name);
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
const slider = () => target.querySelector<HTMLInputElement>('input[type="range"]');
const radio = (value: string) =>
  target.querySelector<HTMLInputElement>(`input[type="radio"][value="${value}"]`);

describe("HeicToJpg", () => {
  it("converts only after Convert, then downloads under the new name", async () => {
    render();
    const convert = button("Convert to JPG");
    expect(convert.getAttribute("disabled")).not.toBeNull();
    const hint = document.getElementById(convert.getAttribute("aria-describedby") ?? "");
    expect(hint?.textContent).toBe(en["heic.addFirst"]);
    const file = heic("IMG_0001.HEIC");
    await add(file);
    expect(rowOf("IMG_0001.HEIC").textContent).toContain(en["heic.status.ready"]);
    expect(rowOf("IMG_0001.HEIC").querySelector(".size")?.textContent).toBe("56.8 kB");
    expect(target.textContent).not.toContain(en["heic.addFirst"]);
    expect(button("Convert 1 file to JPG").getAttribute("aria-describedby")).toBeNull();
    expect(control.calls).toEqual([]);
    button("Convert 1 file to JPG").click();
    await settle();
    const row = rowOf("IMG_0001.HEIC");
    expect(row.textContent).toContain("Converted to JPG");
    expect(row.textContent).toContain("1200 × 800 px · 56.8 kB → 1.2 kB");
    expect(row.textContent).toContain("1200 by 800 pixels, 56.8 kB before, 1.2 kB after.");
    // The size beside the name goes: the result line shows before → after.
    expect(row.querySelector(".size")).toBeNull();
    expect(control.calls).toEqual([
      { name: "IMG_0001.HEIC", options: { format: "jpeg", quality: 0.92 } },
    ]);
    expect(announcer()).toBe("Converted 1 file.");
    expect(document.activeElement?.textContent?.trim()).toBe(en["heic.files"]);
    // The only converted file: its Download is the one primary button.
    expect(button("Download IMG_0001.jpg").classList.contains("btn-primary")).toBe(true);
    button("Download IMG_0001.jpg").click();
    expect(saved.map((s) => s.name)).toEqual(["IMG_0001.jpg"]);
    // Nothing left to convert: "Converted", disabled, not primary, without "Add files first".
    const done = button(en["heic.convertDone"]);
    expect(done.getAttribute("disabled")).not.toBeNull();
    expect(done.classList.contains("btn-primary")).toBe(false);
    expect(done.classList.contains("done")).toBe(true);
    expect(target.querySelectorAll(".btn-primary")).toHaveLength(1);
    expect(target.textContent).not.toContain(en["heic.addFirst"]);
  });

  it("keeps the slider for PNG, disabled, and the notice follows the format", async () => {
    render();
    expect(target.textContent).toContain(en["heic.notice.jpeg"]);
    const range = slider() as HTMLInputElement;
    const output = () => target.querySelector("output");
    expect(range.value).toBe("92");
    expect(range.getAttribute("aria-valuetext")).toBe("92%");
    expect([range.min, range.max]).toEqual(["50", "100"]);
    expect(output()?.getAttribute("for")).toBe(range.id);
    expect(output()?.textContent).toBe("92%");
    radio("png")?.click();
    flushSync();
    expect(slider()).toBe(range);
    expect(range.disabled).toBe(true);
    expect(output()?.textContent).toBe(en["heic.quality.lossless"]);
    expect(target.textContent).toContain(en["heic.notice.png"]);
    expect(target.textContent).not.toContain(en["heic.notice.jpeg"]);
    await add(heic("a.heic"));
    button("Convert 1 file to PNG").click();
    await settle();
    expect(control.calls[0]?.options.format).toBe("png");
    expect(rowOf("a.heic").textContent).toContain("Converted to PNG");
    button("Download a.png").click();
    expect(saved.map((s) => s.name)).toEqual(["a.png"]);
    radio("jpeg")?.click();
    flushSync();
    expect(range.disabled).toBe(false);
    expect(output()?.textContent).toBe("92%");
  });

  it("passes the slider's quality; changed settings keep the old file until converted again", async () => {
    render();
    await add(heic("a.heic"));
    const range = slider() as HTMLInputElement;
    range.value = "60";
    range.dispatchEvent(new Event("input", { bubbles: true }));
    flushSync();
    expect(range.getAttribute("aria-valuetext")).toBe("60%");
    button("Convert 1 file to JPG").click();
    await settle();
    expect(control.calls.at(-1)?.options).toEqual({ format: "jpeg", quality: 0.6 });
    expect(target.textContent).not.toContain(en["heic.stale"]);

    radio("png")?.click();
    flushSync();
    const row = rowOf("a.heic");
    expect(row.textContent).toContain("Converted to JPG");
    // One line under "Convert again", which it describes; none in the row.
    expect(row.textContent).not.toContain(en["heic.stale"]);
    expect(row.getAttribute("aria-describedby")).toBeNull();
    const again = button("Convert 1 file again");
    expect(again.classList.contains("btn-primary")).toBe(true);
    const stale = document.getElementById(again.getAttribute("aria-describedby") ?? "");
    expect(stale?.textContent).toBe(en["heic.stale"]);
    expect(target.querySelectorAll(".btn-primary")).toHaveLength(1);
    button("Download a.jpg").click();
    expect(saved.map((s) => s.name)).toEqual(["a.jpg"]);

    await add(heic("b.heic"));
    expect(() => button("Convert 1 file again")).toThrow();
    expect(button("Convert 2 files to PNG")).toBeTruthy();
    button("Remove b.heic").click();
    await settle();
    button("Convert 1 file again").click();
    await settle();
    expect(control.calls.map((c) => c.options.format)).toEqual(["jpeg", "png"]);
    expect(rowOf("a.heic").textContent).toContain("Converted to PNG");
    expect(target.textContent).not.toContain(en["heic.stale"]);
  });

  it("refuses other formats at once, linking the resizer only when given and when it helps", async () => {
    const avif = new File([readFileSync(`${DIR}av1-image.avif`)], "pic.avif");
    render();
    await add(png("shot.png"), avif);
    expect(rowOf("shot.png").textContent).toContain(
      "This file is a PNG, not HEIC, so there's nothing to convert here.",
    );
    expect(rowOf("shot.png").querySelector("a")).toBeNull();
    expect(rowOf("pic.avif").textContent).toContain(en["heic.error.not-heic.other"]);
    expect(announcer()).toBe("2 files aren't HEIC photos and won't be converted.");
    // Nothing was converted, so the button doesn't read "Converted".
    expect(button("Convert to JPG").getAttribute("disabled")).not.toBeNull();
    expect(target.textContent).not.toContain(en["heic.addFirst"]);
    unmount(component as ReturnType<typeof mount>);

    render({ resizerHref: "/image-resizer/" });
    await add(png("shot.png"), avif);
    const shot = rowOf("shot.png");
    expect(text(shot.querySelector(".error"))).toBe(
      "This file is a PNG, not HEIC. Use the image resizer to convert it.",
    );
    expect(shot.querySelector("a")?.getAttribute("href")).toBe("/image-resizer/");
    expect(rowOf("pic.avif").querySelector("a")).toBeNull();
    expect(control.calls).toEqual([]);
  });

  it("shows per-file errors and linked notes without stopping the batch, and offers one ZIP", async () => {
    control.outcomes.set("bad.heic", { ok: false, code: "damaged", detail: "x" });
    control.outcomes.set("burst.heic", {
      ok: true,
      value: {
        blob: new Blob(["b"], { type: "image/jpeg" }),
        width: 1280,
        height: 960,
        notes: [
          { kind: "multi-image", images: 4 },
          { kind: "may-look-different", reason: "hdr" },
        ],
      },
    });
    render();
    await add(heic("a.heic"), heic("bad.heic"), heic("burst.heic"), heic("A.HEIC"));
    button("Convert 4 files to JPG").click();
    await settle();
    expect(rowOf("bad.heic").textContent).toContain(en["heic.error.damaged"]);
    const burst = rowOf("burst.heic");
    const notes = (burst.getAttribute("aria-describedby") ?? "")
      .split(" ")
      .map((id) => document.getElementById(id)?.textContent);
    expect(notes).toEqual([
      "Contains 4 images: only the main one was converted.",
      "HDR photo: colors may look different.",
    ]);
    expect(burst.querySelectorAll("svg")).toHaveLength(2); // the result icon and Download's
    expect(announcer()).toBe("Converted 3 files. 1 file couldn't be converted.");
    // Two or more converted: "Download all" is the one primary button.
    expect(button(en["heic.downloadZip"]).classList.contains("btn-primary")).toBe(true);
    expect(target.querySelectorAll(".btn-primary")).toHaveLength(1);
    button(en["heic.downloadZip"]).click();
    await settle();
    expect(zipped).toEqual([["a.jpg", "burst.jpg", "A (2).jpg"]]);
    expect(saved.map((s) => s.name)).toEqual(["heic-to-jpg.zip"]);
    expect(target.textContent).toContain("ZIP ready: heic-to-jpg.zip.");
  });

  it("keeps the old file when converting again is cancelled; a mixed ZIP is converted-images.zip", async () => {
    render();
    await add(heic("a.heic"), heic("b.heic"));
    button("Convert 2 files to JPG").click();
    await settle();
    radio("png")?.click();
    flushSync();
    let release = () => {};
    control.hold = new Promise((resolve) => {
      release = resolve;
    });
    control.holdName = "b.heic";
    button("Convert 2 files again").click();
    await settle();
    expect(rowOf("a.heic").textContent).toContain("Converted to PNG");
    expect(rowOf("b.heic").textContent).toContain(en["heic.status.converting"]);
    button(en["heic.cancel"]).click();
    await settle();
    release();
    await settle();
    expect(rowOf("b.heic").textContent).toContain("Converted to JPG");
    expect(target.textContent).toContain(en["heic.stale"]);
    // Stale rows: "Convert again" leads, "Download all" steps back to the outline style.
    expect(button("Convert 1 file again").classList.contains("btn-primary")).toBe(true);
    expect(button(en["heic.downloadZip"]).classList.contains("btn-secondary")).toBe(true);
    expect(target.querySelectorAll(".btn-primary")).toHaveLength(1);
    button(en["heic.downloadZip"]).click();
    await settle();
    expect(zipped).toEqual([["a.png", "b.jpg"]]);
    expect(saved.map((s) => s.name)).toEqual(["converted-images.zip"]);
    expect(target.textContent).toContain("ZIP ready: converted-images.zip.");
  });

  it("shows waiting and converting per file, and Cancel stops the rest", async () => {
    let release = () => {};
    control.hold = new Promise((resolve) => {
      release = resolve;
    });
    render();
    await add(heic("a.heic"), heic("b.heic"));
    button("Convert 2 files to JPG").click();
    await settle();
    expect(rowOf("a.heic").textContent).toContain(en["heic.status.converting"]);
    expect(rowOf("b.heic").textContent).toContain(en["heic.status.queued"]);
    button(en["heic.cancel"]).focus();
    button(en["heic.cancel"]).click();
    await settle();
    release();
    await settle();
    for (const name of ["a.heic", "b.heic"]) {
      expect(rowOf(name).textContent).toContain(en["heic.status.cancelled"]);
    }
    expect(announcer()).toBe("Converted 0 files. Canceled: 2.");
    expect(document.activeElement?.textContent?.trim()).toBe(en["heic.files"]);
    control.hold = null;
    button("Convert 2 files to JPG").click();
    await settle();
    expect(rowOf("b.heic").textContent).toContain("Converted to JPG");
  });

  it("says where Download all would be when the files are too large for one ZIP", async () => {
    // Two results of 300 MiB each: over the 512 MiB ZIP limit together.
    const big = () => {
      const blob = new Blob(["x"], { type: "image/jpeg" });
      Object.defineProperty(blob, "size", { value: 300 * 1024 * 1024 });
      return { ok: true as const, value: { blob, width: 8064, height: 6048, notes: [] } };
    };
    control.outcomes.set("a.heic", big());
    control.outcomes.set("b.heic", big());
    render();
    await add(heic("a.heic"), heic("b.heic"));
    button("Convert 2 files to JPG").click();
    await settle();
    expect(() => button(en["heic.downloadZip"])).toThrow();
    const note = target.querySelector("[data-zip-too-large]");
    expect(note?.textContent).toBe(en["heic.zipTooLarge"]);
    expect(note?.classList.contains("muted")).toBe(true);
    // In the actions row, where the button would be; no number in the text.
    expect(note?.parentElement?.contains(button(en["heic.clear"]))).toBe(true);
    expect(en["heic.zipTooLarge"]).not.toMatch(/\d/);
    // The row Downloads stay secondary: no primary button at all in this state.
    for (const name of ["a.jpg", "b.jpg"]) {
      expect(button(`Download ${name}`).classList.contains("btn-secondary")).toBe(true);
    }
    expect(target.querySelectorAll(".btn-primary")).toHaveLength(0);
  });

  it("moves focus to the next file, the previous one, then the picker on Remove", async () => {
    render();
    await add(heic("a.heic"), heic("b.heic"), heic("c.heic"));
    button("Remove b.heic").click();
    await settle();
    expect(text(document.activeElement)).toBe("Remove c.heic");
    button("Remove c.heic").click();
    await settle();
    expect(text(document.activeElement)).toBe("Remove a.heic");
    button("Remove a.heic").click();
    await settle();
    expect(text(document.activeElement)).toBe(en["heic.dropzone.label"]);
    await add(heic("d.heic"));
    button(en["heic.clear"]).click();
    await settle();
    expect(target.querySelectorAll("li")).toHaveLength(0);
    expect(text(document.activeElement)).toBe(en["heic.dropzone.label"]);
  });
});
